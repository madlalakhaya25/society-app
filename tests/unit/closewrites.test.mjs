// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.107.0 (WO-13), a closed month cannot be changed by any way of saving. Three nets:
//   1. the database is written only by the store (doc_commit in store.js), the server makes its store with the guard of a closed month, and the
//      store asks that guard about every kind of save, in the same transaction as the save (a refused save writes nothing);
//   2. the list of every function that saves a bank line, a tie or note, a deposit, a payment, a ledger entry, other money, money out, a
//      statement or its balances (writescan.mjs reads the code). A new one fails this test until it is on the list, so that whoever adds it
//      thinks of a closed month: does it say something its admin understands, and does closemonth.js know the fields it changes?
//   3. every fix that waits for a second admin is either one that is refused for a closed month, or on the list of those that are not.
import test from 'node:test';
import assert from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { createStore, encode } from '../../supabase/functions/api/lib/store.js';
import { CLOSED, closedGuard, LINE_FIXES, WATCHED } from '../../supabase/functions/api/lib/closemonth.js';
import '../../supabase/functions/api/lib/app.js';
import { fixKinds } from '../../supabase/functions/api/lib/fixes.js';
import { writers } from './writescan.mjs';

const LIB = new URL('../../supabase/functions/api/lib/', import.meta.url), S = 'societies/demo';
const code = (f) => readFileSync(new URL(f, LIB), 'utf8'), files = readdirSync(LIB).filter((f) => f.endsWith('.js'));

/** Everything that saves one of these records, by file. */
const WRITERS = {
  'adminbankfix.js': ['KIND', 'adminBankSplit', 'adminBankGroup', 'adminBankPark', 'adminBankUnpark', 'adminLineIsPayment'], // KIND: money out put right
  'adminbankgap.js': ['KIND', 'tieCopyLine', 'autoTie', 'makeBatchTie', 'adminSaveBankLines', 'adminTieAsk', 'adminTiePutBack', 'adminBankKeys', 'routeChecked'], // KIND: ties two admins make
  'adminapprovals.js': ['rejectOne'], // a suggestion taken off a line
  'adminbankrepair.js': ['makeMove'], 'adminbanktools.js': ['applyRemoveCopy', 'copyBack', 'applyTieHand', 'handBack', 'untieHand', 'applySetMethod', 'methodBack'],
  'admincalls.js': ['adminChecking'], 'admincashfee.js': ['save'], 'adminclosedundo.js': ['undoClosedPayment'],
  'adminclosemonth.js': ['open', 'CLOSE'], // the close and the re-open themselves
  'admindoubles.js': ['adminDoubleProof', 'undoPayment', 'acceptCopy', 'adminRobotUndoDismiss'],
  'adminhandkinds.js': ['applyDecline', 'declineBack', 'applyBook', 'bookBack'], 'adminhistory.js': ['adminRobotAsk'], 'adminjoinfees.js': ['KIND'],
  'adminlinemove.js': ['applyMove', 'moveBack'], 'adminlinkslip.js': ['adminLinkSlip'], 'adminmoneyin.js': ['makeIn'], 'adminmoneyout.js': ['adminSaveOutLines', 'makeOne'],
  'adminmorekinds.js': ['writeDate', 'dateBack'], 'adminolddeposits.js': ['adminOldDepositLink'], 'adminotherundo.js': ['undoOther'], 'adminothermatch.js': ['applyMatch'], 'adminpaircorrection.js': ['applyPair', 'pairBack'],
  'adminnewpics.js': ['adminNewPicture', 'swapOne', 'finish'], // a payment's picture and its trace, and where another payment keeps it: nothing the lock looks at
  'adminpay.js': ['adminDecidePayment', 'adminFixAmount', 'filePayment', 'adminSaveProofFacts', 'adminSetPayMethod', 'adminPaymentProof', 'adminDepositAssign', 'adminRecordFromStatement'],
  'adminproposals.js': ['applySetAmount', 'applyPutBack'], 'adminrestore.js': ['restorePayment'], 'adminreverse.js': ['reversePayment'],
  'adminrobot.js': ['adminRobotSuggest', 'payerSlip', 'adminRobotSuggestUndo'], 'adminsuper.js': ['fixPaidDate', 'moveBankLine', 'fixProof', 'adminReopenPayment'],
  'admintopup.js': ['holdLine', 'askTopUp', 'adminTopUpSuggest', 'adminTopUpDismiss', 'giveBack'], 'alerts.js': ['adminSaveStatement'], 'callstop.js': ['stopOne'],
  'early.js': ['markRun', 'backRun'], 'linkslip.js': ['linkFromMember'], 'member.js': ['saveSlip'], 'migrate.js': ['archiveFor', 'retryLeft'],
  'money.js': ['adminMarkSeen', 'decideMark', 'adminSettleLines', 'adminOtherAdd', 'adminOtherDecide', 'adminLedgerBackfill'], 'payout.js': ['adminPayoutPaid'], 'refunds.js': ['adminRefundPaid'],
  'withdraw.js': ['adminWithdrawPayment'],
  'saywhy.js': ['adminPaymentWhy'], // why a payment was rejected: words only, nothing the lock looks at
};
/** Saves the reader of the code cannot follow, looked at by a person: none of them is one of these records (members, calls, requests, settings, admins, …). */
const OTHERS = {
  'admin.js': ['adminSetDeputy'], 'adminapprovals.js': ['inlineOpen'], 'adminauth.js': ['saveMember'], 'adminbankgap.js': ['adminSetAutoTie'], 'admincalls.js': ['approveOnce'], 'adminclaudeflags.js': ['keepFlag', 'adminFlagAdd', 'adminFlagDismiss'],
  'admindoubles.js': ['closeRun'], 'adminextra.js': ['adminSetExtraTime'], 'adminfamily.js': ['decideMove'], 'adminflags.js': ['syncFlags'], 'adminmembers.js': ['createMember'],
  'adminsuper.js': ['adminSetSuperAlone', 'adminSetConfirmBy', 'adminSetCashFees', 'adminSetLoader', 'setWaitFrom', 'setWait3From', 'adminSetRulesVersion', 'adminCreditHistory'],
  'bankgap.js': ['bankGap'], 'boost.js': ['adminBoost'], 'callline.js': ['writeCall'], 'callstop.js': ['stopTx', 'giftBack', 'saveFigures'], 'errlog.js': ['trimIssues'], 'finalearly.js': ['finalRun'], 'guard.js': ['propose', 'apply', 'adminStopChange'],
  'kin.js': ['closeSignIn'], 'leftundo.js': ['run'], 'linkclaim.js': ['claimLink', 'useLink', 'releaseLink', 'markUsed', 'trimLinks'], 'member.js': ['fileDeathRequest'], 'messages.js': ['adminSetNotice', 'adminSetHelpCell', 'adminSetLook'], 'movehelp.js': ['moveInTx'],
  'payout.js': ['adminSetPayoutApprovers'], 'pot.js': ['adminPot'], 'refunds.js': ['adminSetCertMonths'], 'roster.js': ['put', 'rebuild'], 'throttle.js': ['takeTry', 'giveBack', 'dailyIpTry'],
};
const flat = (o) => Object.entries(o).flatMap(([f, l]) => l.map((n) => `${f} ${n}`));

test('only the store writes the database, and the server gives it the guard of a closed month', () => {
  assert.deepStrictEqual(files.filter((f) => /doc_commit/.test(code(f).replace(/^\s*(\/\/|\*).*$/gm, ''))), ['store.js']);
  assert.deepStrictEqual(files.filter((f) => /createStore\(/.test(code(f))), ['store.js']);
  const rpcs = [...new Set(files.flatMap((f) => [...code(f).matchAll(/rpc\('(\w+)'/g)].map((m) => m[1])))].sort();
  assert.deepStrictEqual(rpcs, ['doc_commit', 'doc_export', 'doc_get', 'doc_query', 'doc_stamp', 'file_sizes', 'file_stats', 'outside_writes_since'], 'a new database function: does it write records? Then it goes past the guard');
  assert.match(readFileSync(new URL('../index.ts', LIB), 'utf8'), /env\.db = createStore\(\{ url, key, guard: closedGuard \}\)/);
  // In the store every save but the creating of nothing goes through the one door: one commit after the guard, one for what it need not see.
  const store = code('store.js');
  assert.strictEqual([...store.matchAll(/await commit\(|: commit\(/g)].length, 2);
  // Only the close and the re-open write which months are closed: a save that writes it is not looked at.
  assert.deepStrictEqual(files.filter((f) => /indexPath|closedMonths/.test(code(f).replace(/^\s*(\/\/|\*).*$/gm, ''))).sort(), ['adminclosemonth.js', 'closemonth.js', 'reads.js']);
});

test('every way of saving asks the guard first, in the same save: a transaction, set, update, create, delete and a batch', async () => {
  const lock = { id: '2026-11-01_2026-11-30', from: '2026-11-01', to: '2026-11-30', keys: ['L00000000000000a1'], deps: [], sums: [], nos: ['P-9001'], dated: [] };
  const docs = { [`${S}/stats/closedMonths`]: { list: [{ id: lock.id, lock: 'store-test' }] }, [`${S}/monthLocks/store-test`]: lock, [`${S}/payments/P-9001`]: { status: 'confirmed', amount: 75 }, [`${S}/statementLines/L00000000000000a1`]: { payNos: ['P-9001'] } };
  const sent = [];
  const fetchImpl = async (url, { body }) => {
    const fn = url.split('/').pop(), b = JSON.parse(body); if (fn === 'doc_commit') sent.push(b);
    const out = fn === 'doc_get' ? b.paths.map((path) => ({ path, data: docs[path] ? encode(docs[path]) : null, version: docs[path] ? 7 : 0 })) : { ok: true };
    return new Response(JSON.stringify(out), { status: 200 });
  };
  const db = createStore({ url: 'http://db.test', key: 'k', fetchImpl, guard: closedGuard }), line = db.doc(`${S}/statementLines/L00000000000000a1`), pay = db.doc(`${S}/payments/P-9001`), free = db.doc(`${S}/statementLines/L00000000000000b2`);
  const ways = { set: () => line.set({ note: 'x' }), merge: () => line.set({ note: 'x' }, { merge: true }), update: () => pay.update({ amount: 80 }), create: () => db.doc(`${S}/ledger/pay-P-9001-undo`).create({ kind: 'payment', ref: 'P-9001', day: '2026-12-01' }), delete: () => line.delete(),
    batch: () => { const b = db.batch(); b.set(free, { note: 'x' }); b.delete(line); return b.commit(); },
    transaction: () => db.runTransaction(async (tx) => { await tx.get(pay); tx.set(free, { note: 'x' }); tx.update(pay, { status: 'undone' }); }) };
  for (const [name, go] of Object.entries(ways)) await assert.rejects(go(), (e) => e.message === CLOSED && e.code === 'failed-precondition', name);
  assert.strictEqual(sent.length, 0, 'nothing reached the database');
  await free.set({ note: 'x' });
  assert.strictEqual(sent.length, 1);
  assert.ok(JSON.stringify(sent[0]).includes(`${S}/stats/closedMonths`), 'the save depends on which months are closed: a close at the same moment makes it try again');
});

test('the list of what writes these records is whole: a new way of writing them must be added here, with a closed month in mind', () => {
  const found = writers([...WATCHED, 'statements', 'closedMonths', 'monthLocks']), known = [...flat(WRITERS), ...flat(OTHERS)];
  assert.deepStrictEqual(Object.keys(found).filter((k) => !known.includes(k)), [], 'new: it is refused for a closed month by the store already; put it in WRITERS (or OTHERS) and add a case to closemonth.test.mjs when it changes a line, a payment or either side');
  assert.deepStrictEqual(known.filter((k) => !found[k]), [], 'not there any more: take it off the list');
  assert.deepStrictEqual(flat(OTHERS).filter((k) => found[k].some((c) => c !== '?')), [], 'these save one of the records after all');
  assert.strictEqual(new Set(known).size, known.length);
});

test('every fix that waits for a second admin is refused for a closed month, or is one that touches no bank line and no payment on one', () => {
  // Members, families, holds, credit, contributions and the close itself. fixProof changes a payment's picture only.
  const FREE = ['takeCredit', 'closeRemove', 'stopCall', 'memberLeft', 'fixProof', 'waitFrom', 'wait3From', 'askedDay', 'kinTakeover', 'kinUndo', 'leftUndo', 'earlyHelp', 'earlyBack', 'earlyMore', 'moveHelp', 'finalEarly', 'usedLine', 'holdChain', 'overBanked', 'closeMonth', 'reopenMonth'];
  assert.deepStrictEqual(fixKinds().filter((k) => !LINE_FIXES.includes(k)).sort(), [...FREE].sort());
  for (const k of LINE_FIXES) assert.ok(fixKinds().includes(k), k);
});
