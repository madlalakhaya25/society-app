// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Claude (the robot) and "view as member": what they may never do is refused before any action runs. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../supabase/functions/api/lib/core.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import { asAdmin } from '../../supabase/functions/api/lib/adminauth.js';
import { signViewToken, signMemberToken, VIEW_MINUTES } from '../../supabase/functions/api/lib/signin.js';
import { VIEW_ONLY } from '../../supabase/functions/api/lib/member.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { confirmBlock, proofAddBlock } from '../../supabase/functions/api/lib/rules.js';

const KEY = 'unit-test-robot-key-0123456789abcdef-made-up';

/**
 * A tiny document store with only what these tests need. Any use not listed here throws, so a refusal that happens "before any
 * action runs" really did not reach the data. writes collects what was written (robotCalls, the hourly count).
 */
function fakeDb(docs = {}) {
  const writes = [];
  const snap = (path) => ({ exists: path in docs, data: () => docs[path], ref: { path } });
  const db = {
    writes,
    doc: (path) => ({ path, get: async () => snap(path), set: async (d) => { writes.push([path, d]); docs[path] = d; } }),
    collection: (path) => ({
      get: async () => ({ docs: Object.keys(docs).filter((p) => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1).map(snap) }),
      add: async (d) => { writes.push([path, d]); },
      doc: () => ({ set: async (d) => { writes.push([path, d]); } }),
      where: () => { throw new Error('no queries in this test'); },
    }),
    getAll: async (...refs) => refs.map((r) => snap(r.path)),
    runTransaction: async (fn) => fn({ get: async (r) => snap(r.path), set: (r, d) => { writes.push([r.path, d]); docs[r.path] = d; } }),
  };
  return db;
}

async function call(fn, data, headers = {}) {
  const r = await handle(new Request('http://localhost/functions/v1/api', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ fn, data }) }));
  return { status: r.status, body: await r.json() };
}

test.beforeEach(async () => {
  env.robotKeyHash = await robot.keyHash(KEY);
  env.secret = async () => 'unit-test-session-key';
  env.db = fakeDb();
});

test('the key: only its SHA-256 hash is kept; off with no hash; wrong, short or empty keys are refused', async () => {
  assert.match(await robot.keyHash('abc'), /^[0-9a-f]{64}$/);
  assert.strictEqual(await robot.keyHash('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const t = await robot.robotFromKey(KEY);
  assert.deepStrictEqual([t.robot, t.email], [true, robot.ROBOT_EMAIL]);
  for (const bad of ['', 'short', KEY + 'x', KEY.slice(0, -1) + 'X']) await assert.rejects(robot.robotFromKey(bad), { code: 'unauthenticated' });
  env.robotKeyHash = '';
  await assert.rejects(robot.robotFromKey(KEY), { code: 'unauthenticated', message: /switched off/ });
});

test('a wrong or missing key is refused by the api', async () => {
  for (const k of ['', 'not-the-key-but-long-enough-to-try-0000000', KEY.toUpperCase()]) {
    const r = await call('adminRecordFromStatement', { sid: 'demo', bp: 'BP-0001', amount: 75 }, { 'x-robot-key': k });
    assert.strictEqual(r.status, 401, `key "${k.slice(0, 8)}" should be refused`);
  }
  const none = await call('adminRecordFromStatement', { sid: 'demo', bp: 'BP-0001', amount: 75 });
  assert.strictEqual(none.status, 401, 'no key and no sign-in is refused');
  env.robotKeyHash = '';
  assert.strictEqual((await call('read', { path: 'societies/demo' }, { 'x-robot-key': KEY })).status, 401, 'robot access switched off');
});

const FORBIDDEN = [
  'adminKin', // who signs in after the main member died
  'adminTopUp', 'adminTopUpDismiss', // 2.83.0: Claude only suggests a top-up; a person asks for it and a different person confirms it
  // money decisions: never confirm or reject anything, never payouts
  'adminDecidePayment', 'adminCreditDecide', 'adminOtherDecide', 'adminPayoutPrepare', 'adminPayoutWithdraw', 'adminPayoutApprove', 'adminPayoutPaid', 'adminPayoutProof',
  // paying a family in parts (2.20.0): never records a phone call, finishes, stops payments or types a bank letter's details
  'adminPayoutCall', 'adminPayoutFinish', 'adminPartsStop', 'adminBankLetterFacts', 'memberBankLetter',
  'adminSetPayoutApprovers', 'adminRefundPrepare', 'adminRefundPaid', 'adminUndoPayment', 'adminAddCredit', 'adminRecordCash', 'adminDepositAssign',
  // 2.22.0: it may suggest undoing a confirmed copy, never undo one (one at a time or the ticked list) or dismiss a suggestion
  'adminUndoRobotCopies', 'adminRobotUndoDismiss',
  // 2.91.1: never asks to undo other money, never rejects several payments
  'adminOtherUndo', 'adminRejectPayments',
  'adminPaymentWhy', // 2.128.0: why a payment was rejected is a person's answer
  // 2.40.0: it may suggest bank line repairs, never check, ask, drop or approve them, and never open a file by itself
  'adminBankRepair', 'adminBankRepairDrop', 'adminFixDecide',
  'adminOldDepositLink', 'adminOtherAdd', 'adminSaveProofFacts', 'adminSetPayMethod', 'adminDoubleKeep', 'adminDoubleProof', 'adminCloseCall',
  // 2.72.1 (the owner: "make claude suggest only"): every action that writes, asks for or takes off a bank line tie, or saves the
  // statement the app ties from. Claude only suggests (adminTieAsk, and adminSettleLines with payments, both kept on the line).
  'adminSaveBankLines', 'adminAutoTie', 'adminSetAutoTie', 'adminTiePutBack', 'adminBankKeys', 'adminBankGroup', 'adminBankSplit', 'adminBankPark',
  'adminSetConfirmBy', 'adminSetDeputy', // 2.103.0: never switches who confirms payments, never makes a deputy
  'adminCashFees', 'adminSetCashFees', // 2.100.0: never sees or switches the cash deposit fees in the ledger
  'adminJoinFees', 'adminJoinFeesAsk', // 2.101.0: never sees, makes or changes a joining fees group
  'adminBankUnpark', 'adminCashBatch', 'adminUsedLineRepair', 'adminOtherCorrect',
  // one admin, one decision (2.6.0): never takes, takes over or gives back a claim on a payment
  'adminChecking',
  // 2.26.0: it may read the payer register and suggest a link, never decide one or change the register; flags,
  // extra time (a rule change with two full admins), the To do lists and This week are people's work
  // 2.36.0: nor tidy the payer list (adminPayerTidy confirms links: a person's tap)
  'adminPayerDecide', 'adminPayerSave', 'adminPayerTidy', 'adminFlags', 'adminExtraTime', 'adminSetExtraTime', 'adminTodoMore', 'adminTodoExtras', 'adminThisWeek', 'adminPledge',
  // members, families and support requests
  'adminMember', 'adminAddMember', 'adminFamily', 'adminAllowFamily', 'adminDecideApproval', 'adminUpdateRequest', 'adminReportDeath', 'adminRegExtend',
  // admins and settings
  'adminSetAdmin', 'adminConfirmChange', 'adminStopChange', 'adminNewPin', 'adminChangePin', 'adminActivate', 'adminAcceptPopia', 'adminSetCertMonths',
  'adminSetNotice', 'adminSetHelpCell', 'adminSetLook', 'adminSetLoader', 'adminFileLink',
  // 2.72.3: deciding Claude's own "seen in the bank" marks, and their list
  'adminSeenDecide', 'adminSeenPending', 'adminWaitingMoney',
  // super admin, and everything a member does
  'adminViewAs', 'adminFixPaidDate', 'adminMoveBankLine', 'adminFixProof', 'adminReopenPayment',
  'adminReversePreview', 'adminReversePayment', // 2.104.0
  'adminSwapPictures', // 2.111.0: it may send a new statement picture, never swap one in or delete one
  'submitPayment', 'submitRequest', 'acceptPopia', 'memberSaveFamily', 'memberChangeCode', 'memberSetId', 'memberHold', 'memberChoose', 'memberBuddy',
];

test('the robot is refused every action it may never do, before the action runs', async () => {
  env.db = { doc() { throw new Error('touched the data'); }, collection() { throw new Error('touched the data'); }, runTransaction() { throw new Error('touched the data'); } };
  for (const fn of FORBIDDEN) {
    assert.ok(!robot.robotMay(fn), `${fn} must not be allowed`);
    const r = await call(fn, { sid: 'demo', no: 'P-0001', decision: 'confirmed', bp: 'BP-0001' }, { 'x-robot-key': KEY });
    assert.strictEqual(r.status, 403, `${fn}: ${JSON.stringify(r.body)}`);
    assert.match(r.body.error.message, /Claude \(the robot\) cannot do this/);
  }
});

test('the robot may read, record from the statement, add a proof, look up what is owed, run the money check and leave suggestions; nothing else', () => {
  // 2.84.0: propose a fix and read the list of proposals (adminproposals.js); a full admin accepts and a different one confirms.
  // 2.84.2: leave a flag and read the flags (adminclaudeflags.js); a full admin (a person) dismisses one.
  // 2.87.0: read the asks ("Ask Claude to fix this") and mark one answered (adminapprovals.js); never the approvals inbox itself.
  // 2.111.0: send a new statement picture for one it made (adminnewpics.js); a super admin swaps it in, never Claude.
  assert.deepStrictEqual([...robot.ROBOT_ACTIONS].sort(), ['adminBankGap', 'adminBankRepairSuggest', 'adminBookOutSuggest', 'adminClaudeAsks', 'adminClaudeFlags', 'adminDeposits', 'adminEarlySuggest', 'adminFlagAdd', 'adminMarkSeen', 'adminMoneyFigures', 'adminNewPicture', 'adminOwed', 'adminPayerSuggest', 'adminPayers', 'adminPaymentProof', 'adminProposalAdd', 'adminProposals', 'adminRecordFromStatement',
    'adminRobotBankQueue', 'adminRobotDoubleNote', 'adminRobotQueue', 'adminRobotSuggest', 'adminRobotSuggestUndo', 'adminRoster', 'adminSaveOutLines', 'adminSettleLines', 'adminTieAsk', 'adminTopUpSuggest', 'adminTopUps']);
  assert.ok(robot.robotMay('read'));
});

test('only the listed actions let the robot in (asAdmin { robot: true }), and each of them does', () => {
  const dir = new URL('../../supabase/functions/api/lib/', import.meta.url);
  const letIn = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const m of src.matchAll(/export const (\w+) = onCall\([\s\S]*?\n\}\);/g)) if (/robot: true/.test(m[0])) letIn.push(m[1]);
  }
  assert.deepStrictEqual(letIn.sort(), [...robot.ROBOT_ACTIONS].sort());
});

test('asAdmin refuses the robot unless the action allows it, and needs a super admin for it to work for', async () => {
  const req = { auth: { token: { robot: true, email: robot.ROBOT_EMAIL } } };
  env.db = { doc() { throw new Error('touched the data'); }, collection() { throw new Error('touched the data'); } };
  await assert.rejects(asAdmin(req, 'demo', { full: true }), { code: 'permission-denied' });
  env.db = fakeDb({ 'societies/demo': { popiaVersion: '2' }, 'societies/demo/admins/b@test.local': { email: 'b@test.local', name: 'Other Admin', role: 'full' } });
  await assert.rejects(asAdmin(req, 'demo', { full: true, robot: true }), { code: 'permission-denied', message: /super admin/ });
  env.db = fakeDb({ 'societies/demo': { popiaVersion: '2' }, 'societies/demo/admins/o@test.local': { email: 'o@test.local', name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } } });
  const { admin } = await asAdmin(req, 'demo', { full: true, robot: true });
  // For the two-admin rule the robot is the owner it works for (email); via marks that Claude did it.
  assert.deepStrictEqual([admin.name, admin.email, admin.via, admin.role, admin.robot, admin.super, admin.forEmail], ['Claude for Owner', 'o@test.local', robot.ROBOT_EMAIL, 'robot', true, false, 'o@test.local']);
});

test('two-admin rule: what Claude records or adds for the owner counts as the owner\'s, so the owner cannot confirm it', () => {
  const owner = 'o@test.local', other = 'b@test.local';
  const byRobot = { no: 'P-0001', recordedBy: owner, recordedByName: 'Claude for Owner', recordedVia: robot.ROBOT_EMAIL };
  assert.match(confirmBlock(owner, byRobot), /Claude recorded this payment for you/);
  assert.strictEqual(confirmBlock(other, byRobot), '', 'a different admin may confirm it');
  const proofByRobot = { no: 'P-0002', recordedBy: other, proofAddedBy: 'Claude for Owner', proofAddedByEmail: owner, proofAddedVia: robot.ROBOT_EMAIL };
  assert.match(confirmBlock(owner, proofByRobot), /Claude added the proof of this payment for you/);
  assert.match(confirmBlock(other, proofByRobot), /You recorded this cash yourself/, 'the one who recorded it still cannot');
  assert.strictEqual(confirmBlock('x@test.local', proofByRobot), '');
  // Unchanged for people: a person adding a proof does not stop them confirming; recording or re-opening does.
  assert.strictEqual(confirmBlock(owner, { recordedBy: other, proofAddedByEmail: owner, proofAddedVia: null }), '');
  assert.match(confirmBlock(owner, { recordedBy: owner }), /You recorded this cash yourself/);
  assert.match(confirmBlock(owner, { recordedBy: other, reopened: { byEmail: owner } }), /You re-opened this payment/);
  assert.strictEqual(confirmBlock(owner, { recordedBy: undefined }), '', 'a member\'s own upload');
});

test('proof rule: the robot adds the first proof while a payment waits or after it was confirmed; never replaces, never rejected or undone', () => {
  for (const status of ['to-check', 'confirmed']) {
    assert.strictEqual(proofAddBlock({ status }, true), '', `${status}, no proof`);
    assert.strictEqual(proofAddBlock({ status, file: '' }, true), '', `${status}, empty file`);
    assert.match(proofAddBlock({ status, file: 'societies/demo/payments/P-0001/x.pdf' }, true), /only add a proof to a payment that has none/);
  }
  for (const status of ['rejected', 'undone', 'moved', undefined]) assert.match(proofAddBlock({ status }, true), /waiting for a check or confirmed, not to one that was rejected or undone/);
  assert.strictEqual(proofAddBlock(undefined, true), 'Payment not found.');
  // People (full admins) are unchanged: only while the payment waits for a check, and they may replace a proof.
  assert.strictEqual(proofAddBlock({ status: 'to-check', file: 'x.pdf' }, false), '');
  for (const status of ['confirmed', 'rejected', 'undone']) assert.match(proofAddBlock({ status }, false), /only be added while the payment is waiting for a check/);
});

/**
 * A small store for adminPaymentProof through the api: the fakeDb above plus equality queries, update and a transaction that can
 * update. files collects uploads.
 */
function proofDb(docs) {
  const base = fakeDb(docs);
  const files = [];
  const match = (path, field, value) => Object.keys(docs).filter((p) => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1 && docs[p][field] === value);
  const snap = (path) => ({ exists: path in docs, data: () => docs[path], ref: { path } });
  let n = 0;
  const db = {
    ...base,
    doc: (path) => ({ path, get: async () => snap(path), set: async (d) => { base.writes.push([path, d]); docs[path] = d; } }),
    collection: (path) => ({
      ...base.collection(path),
      doc: () => ({ path: `${path}/auto${++n}` }),
      where: (field, op, value) => { assert.strictEqual(op, '=='); return { limit: () => ({ get: async () => ({ docs: match(path, field, value).map(snap) }) }) }; },
    }),
    runTransaction: async (fn) => fn({
      get: async (r) => snap(r.path),
      set: (r, d) => { base.writes.push([r.path, d]); docs[r.path] = d; },
      update: (r, d) => { base.writes.push([r.path, d]); docs[r.path] = { ...docs[r.path], ...d }; },
    }),
  };
  return { db, files, upload: async (path, buf, type) => { files.push(path); } };
}

test('the robot adds a proof through the api to a waiting or confirmed payment with none; nothing else on the payment changes', async () => {
  const pay = (no, status, extra = {}) => ({ no, bp: 'BP-0001', amount: 75, items: ['L-0001'], status, decidedBy: status === 'confirmed' ? 'Admin B' : undefined, ...extra });
  const docs = {
    'societies/demo': { popiaVersion: '2' },
    'societies/demo/admins/o@test.local': { email: 'o@test.local', name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    'societies/demo/members/BP-0001': { bp: 'BP-0001', onHold: false, credit: 0 },
    'societies/demo/payments/P-0001': pay('P-0001', 'to-check'),
    'societies/demo/payments/P-0002': pay('P-0002', 'confirmed'),
    'societies/demo/payments/P-0003': pay('P-0003', 'confirmed', { file: 'societies/demo/payments/P-0003/old.pdf', fileHash: 'old' }),
    'societies/demo/payments/P-0004': pay('P-0004', 'rejected'),
    'societies/demo/payments/P-0005': pay('P-0005', 'undone'),
    'societies/demo/payments/P-0006': pay('P-0006', 'to-check', { file: 'societies/demo/payments/P-0006/old.pdf', fileHash: 'old6' }),
  };
  const { db, files, upload } = proofDb(docs);
  env.db = db;
  env.files = { upload };
  const member = JSON.stringify(docs['societies/demo/members/BP-0001']);
  const pic = (t) => ({ type: 'image/png', data: Buffer.from(`\x89PNG\r\n\x1a\nmade-up statement picture ${t}`, 'binary').toString('base64') }); // a PNG's first bytes (2.81.0)

  for (const [no, status, action] of [['P-0001', 'to-check', 'Added the proof of a payment'], ['P-0002', 'confirmed', 'Added the proof of a payment (confirmed)']]) {
    const before = { ...docs[`societies/demo/payments/${no}`] };
    const r = await call('adminPaymentProof', { sid: 'demo', no, file: pic(no) }, { 'x-robot-key': KEY });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.result.status, status);
    const after = docs[`societies/demo/payments/${no}`];
    assert.ok(after.file && files.includes(after.file) && /^[0-9a-f]{64}$/.test(after.fileHash));
    assert.deepStrictEqual([after.proofAddedBy, after.proofAddedByEmail, after.proofAddedVia], ['Claude for Owner', 'o@test.local', robot.ROBOT_EMAIL]);
    for (const k of ['status', 'amount', 'items', 'bp', 'decidedBy']) assert.deepStrictEqual(after[k], before[k], `${no}: ${k} unchanged`);
    const logLine = db.writes.find(([p, d]) => p.startsWith('societies/demo/log/') && d.details === `${no} BP-0001`);
    assert.deepStrictEqual([logLine[1].action, logLine[1].admin, logLine[1].via], [action, 'Claude for Owner', robot.ROBOT_EMAIL]);
  }
  assert.strictEqual(JSON.stringify(docs['societies/demo/members/BP-0001']), member, 'holds and credit untouched');

  // Refused, and nothing stored: a proof already there (waiting or confirmed), rejected, undone.
  const uploads = files.length;
  for (const [no, why] of [['P-0003', /only add a proof to a payment that has none/], ['P-0006', /only add a proof to a payment that has none/],
    ['P-0004', /not to one that was rejected or undone/], ['P-0005', /not to one that was rejected or undone/], ['P-0002', /only add a proof to a payment that has none/]]) {
    const before = JSON.stringify(docs[`societies/demo/payments/${no}`]);
    const r = await call('adminPaymentProof', { sid: 'demo', no, file: pic('again ' + no) }, { 'x-robot-key': KEY });
    assert.strictEqual(r.status, 400, `${no}: ${JSON.stringify(r.body)}`);
    assert.match(r.body.error.message, why);
    assert.strictEqual(JSON.stringify(docs[`societies/demo/payments/${no}`]), before, `${no} unchanged`);
  }
  assert.strictEqual(files.length, uploads, 'no file stored for a refusal');

  // The same picture as another payment's proof: refused, saying so plainly; on a confirmed payment even with allowDup.
  docs['societies/demo/payments/P-0007'] = pay('P-0007', 'confirmed');
  const dup = await call('adminPaymentProof', { sid: 'demo', no: 'P-0007', file: pic('P-0001') }, { 'x-robot-key': KEY });
  assert.match(dup.body.error.message, /^Possible duplicate: this proof was already used for P-0001 .*Claude \(the robot\) did not add it/);
  const dup2 = await call('adminPaymentProof', { sid: 'demo', no: 'P-0007', file: pic('P-0001'), allowDup: true }, { 'x-robot-key': KEY });
  assert.match(dup2.body.error.message, /already confirmed and nobody checks it again/);
  assert.ok(!docs['societies/demo/payments/P-0007'].file, 'P-0007 still has no proof');

  // A wrong or missing key never reaches the payment.
  for (const headers of [{ 'x-robot-key': 'not-the-key-but-long-enough-to-try-0000000' }, { 'x-robot-key': '' }, {}]) {
    const r = await call('adminPaymentProof', { sid: 'demo', no: 'P-0007', file: pic('P-0007') }, headers);
    assert.strictEqual(r.status, 401);
  }
  assert.ok(!docs['societies/demo/payments/P-0007'].file);
});

test('a super admin flag on a limited admin counts for nothing', async () => {
  env.db = fakeDb({ 'societies/demo': { popiaVersion: '2' }, 'societies/demo/admins/l@test.local': { email: 'l@test.local', name: 'Limited', role: 'limited', super: true, popia: { version: '2' } } });
  const { admin } = await asAdmin({ auth: { token: { email: 'l@test.local', email_verified: true } } }, 'demo');
  assert.strictEqual(admin.super, false);
  assert.strictEqual(await robot.robotFor('demo'), null, 'the robot does not work for a limited admin');
});

test('robot calls are counted (at most ROBOT_PER_HOUR an hour) and kept, never with the key', async () => {
  const db = fakeDb({ 'societies/demo': { popiaVersion: '2' }, 'societies/demo/admins/o@test.local': { email: 'o@test.local', name: 'Owner', role: 'full', super: true, popia: { version: '2' } } });
  env.db = db;
  const r = await call('read', { path: 'societies/demo/admins/o@test.local' }, { 'x-robot-key': KEY });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.result.data.hasPin, false, 'PINs stay hidden from the robot too');
  const kept = db.writes.find(([p]) => p === 'societies/demo/robotCalls');
  assert.deepStrictEqual([kept[1].fn, kept[1].what, kept[1].ok], ['read', 'admins/o@test.local', true]);
  assert.ok(!JSON.stringify(db.writes).includes(KEY), 'the key is never written');
  db.writes.length = 0;
  env.db = fakeDb({ 'societies/demo/private/robot': { hourKey: Math.floor(Date.now() / 36e5), count: robot.ROBOT_PER_HOUR } });
  const over = await call('read', { path: 'societies/demo' }, { 'x-robot-key': KEY });
  assert.strictEqual(over.status, 429);
  assert.strictEqual(robot.robotWhat('adminRecordFromStatement', { bp: 'BP-0042', amount: 75, date: '2026-12-01', file: { data: 'xx' } }), 'BP-0042 R75 2026-12-01');
});

test('view as member: a 30-minute token; every change is refused, reads go through; it stops when the admin is no longer super', async () => {
  assert.strictEqual(VIEW_MINUTES, 30);
  const now = Date.now();
  const tok = await signViewToken({ role: 'member', sid: 'demo', bp: 'BP-0001', viewAs: 's@test.local' }, now);
  assert.strictEqual(JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()).exp - now, 30 * 60e3);
  const docs = { 'societies/demo': { name: 'Demo' }, 'societies/demo/admins/s@test.local': { email: 's@test.local', role: 'full', super: true },
    'societies/demo/members/BP-0001': { bp: 'BP-0001', name: 'Made Up', status: 'active' } };
  env.db = fakeDb(docs);
  for (const fn of ['submitPayment', 'submitRequest', 'acceptPopia', 'memberSaveFamily', 'memberChangeCode', 'memberSetId', 'memberRequestAddPerson', 'adminDecidePayment']) {
    const r = await call(fn, { sid: 'demo', agree: true }, { 'x-member-token': tok });
    assert.strictEqual(r.status, 403, fn);
    assert.strictEqual(r.body.error.message, VIEW_ONLY);
  }
  const read = await call('read', { path: 'societies/demo/members/BP-0001' }, { 'x-member-token': tok });
  assert.strictEqual(read.body.result.data.name, 'Made Up', 'the member page reads as the member');
  docs['societies/demo/admins/s@test.local'] = { email: 's@test.local', role: 'full' };
  assert.strictEqual((await call('read', { path: 'societies/demo/members/BP-0001' }, { 'x-member-token': tok })).status, 403, 'no longer super: the view stops');
  // An ordinary member session is not affected.
  const own = await signMemberToken({ role: 'member', sid: 'demo', bp: 'BP-0001' }, now);
  assert.strictEqual((await call('read', { path: 'societies/demo/members/BP-0001' }, { 'x-member-token': own })).status, 200);
});

test('2.55.2: the queue saves a bank letter as C-0003-letter.jpg; no other name is ever used for a file', async () => {
  const files = [], root = mkdtempSync(join(tmpdir(), 'robot-queue-')), dir = join(root, 'queue');
  const srv = createServer((req, res) => {
    if (req.method === 'GET') { files.push(req.url); res.end('made-up file'); return; }
    const f = (name) => ({ url: `http://127.0.0.1:${srv.address().port}/${name}`, ext: '.jpg' });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ result: { payments: [{ no: 'P-0101', proofs: [f('slip')] }, { no: 'P-0102-letter', proofs: [f('bad1')] }, { no: '../P-0103', proofs: [f('bad2')] }],
      requests: [{ no: 'C-0003', certificate: f('cert') }], letters: [{ no: 'C-0003', letter: f('letter') }, { no: 'C-0004-x', letter: f('bad3') }], pairs: [] } }));
  });
  try {
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
    const env2 = { PATH: process.env.PATH, BP_API: `http://127.0.0.1:${srv.address().port}/api`, BP_SID: 'demo', BP_ROBOT_KEY: 'made-up-key' };
    const out = await new Promise((ok, no) => execFile(process.execPath, [fileURLToPath(new URL('../../tools/money/robot.mjs', import.meta.url)), 'queue', dir], { env: env2 }, (e, stdout) => (e ? no(e) : ok(JSON.parse(stdout)))));
    assert.deepStrictEqual(out.letters.map((l) => l.file), ['C-0003-letter.jpg', '']);
    assert.deepStrictEqual([out.requests[0].file, out.payments.map((p) => p.files)], ['C-0003.jpg', [['P-0101.jpg'], [], []]]);
    assert.deepStrictEqual(readdirSync(dir).sort(), ['C-0003-letter.jpg', 'C-0003.jpg', 'P-0101.jpg']);
    assert.deepStrictEqual(files.sort(), ['/cert', '/letter', '/slip'], 'a name that does not fit is not even fetched');
  } finally { srv.close(); rmSync(root, { recursive: true, force: true }); }
});
