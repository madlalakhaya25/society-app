// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.34.0, the owner's trim of 19 December 2026: only five things still need a second full admin (undoing a confirmed payment,
// paying a family more than the bank has shown, moving a bank line, back-dating the day a person was asked for, changing the start
// of the waiting period) and a cellphone change. For each, the admin who asked can never approve it. Everything else is done by one
// full admin with a reason, and what was already waiting from before is approved by any full admin, the asker included.
// With the small in-memory store (memdb.mjs). All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { askFix, adminFixDecide, approveBlock, needsSecond, TWO_ADMIN_FIXES, fixKinds } from '../../supabase/functions/api/lib/fixes.js';
import { adminUndoPayment, adminAddCredit, adminCreditDecide } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminUndoClosedPayment } from '../../supabase/functions/api/lib/adminclosedundo.js';
import { adminFixAmount } from '../../supabase/functions/api/lib/adminpay.js';
import { adminMember } from '../../supabase/functions/api/lib/adminmembers.js';
import { askCellChange, adminCellDecide } from '../../supabase/functions/api/lib/admincells.js';
import { adminFixPaidDate } from '../../supabase/functions/api/lib/adminsuper.js';
import { adminTodoMore } from '../../supabase/functions/api/lib/adminweek.js';
import '../../supabase/functions/api/lib/payout.js';
import '../../supabase/functions/api/lib/adminrestore.js';
import '../../supabase/functions/api/lib/adminusedline.js';
import '../../supabase/functions/api/lib/adminholdchain.js';
import '../../supabase/functions/api/lib/adminbankrepair.js';
import '../../supabase/functions/api/lib/adminmoneyout.js';
import '../../supabase/functions/api/lib/adminclosedundo.js';
import '../../supabase/functions/api/lib/adminclosemonth.js'; // 2.107.0: closeMonth, reopenMonth
import '../../supabase/functions/api/lib/early.js'; // 2.55.8: earlyHelp, earlyBack
import '../../supabase/functions/api/lib/earlymore.js'; // 2.110.0: earlyMore
import '../../supabase/functions/api/lib/movehelp.js'; // 2.118.0: moveHelp
import '../../supabase/functions/api/lib/finalearly.js'; // 2.120.0: finalEarly
import '../../supabase/functions/api/lib/adminbankgap.js'; // 2.56.0: tieLines
import '../../supabase/functions/api/lib/kin.js'; // kinTakeover, kinUndo
import '../../supabase/functions/api/lib/leftundo.js';
import '../../supabase/functions/api/lib/adminbankfix.js'; // 2.58.0: otherCorrect
import '../../supabase/functions/api/lib/admincash.js'; // 2.72.0: tieBatch
import '../../supabase/functions/api/lib/adminjoinfees.js'; // 2.101.0: joinFees
import '../../supabase/functions/api/lib/adminotherundo.js'; // 2.91.1: undoOther
import '../../supabase/functions/api/lib/callstop.js'; // 2.76.0: stopCall
import '../../supabase/functions/api/lib/adminbanktools.js'; // 2.85.0: untieHand
import '../../supabase/functions/api/lib/adminhandjoin.js'; // 2.109.0: joinHand
import '../../supabase/functions/api/lib/adminreverse.js'; // 2.104.0: reversePayment
import { memDb } from './memdb.mjs';

const SID = 'demo';
const OWNER = 'o@test.local', B = 'b@test.local', C = 'c@test.local';
const S = `societies/${SID}`;
const ADMIN_B = { email: B, name: 'Admin B', role: 'full' };
const at = (h) => new Date(Date.parse('2026-12-03T08:00:00Z') + h * 36e5);

/** A made-up society: three full admins, two members, one confirmed payment with its ledger entry. */
function world() {
  return {
    [S]: { name: 'Demo', levy: 75, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${C}`]: { email: C, name: 'Admin C', role: 'full', popia: { version: '2' } },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, openedAt: at(-100) },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0042`]: { bp: 'BP-0042', name: 'Made', surname: 'Up', status: 'active', cell: '0820000001', credit: 50, calls: { 'L-0001': 'paid' },
      family: [{ id: 'k1', name: 'Kin Pretend', role: 'next-of-kin', cell: '0820000002' }] },
    [`${S}/members/BP-0043`]: { bp: 'BP-0043', name: 'Also', surname: 'Invented', status: 'active', credit: 0, calls: { 'L-0001': 'paid' } },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0042', amount: 75, items: ['L-0001'], paidOn: '2026-12-03', status: 'confirmed', decidedBy: 'Admin C', receivedAt: at(0), applied: { paid: ['L-0001'], credit: 0 } },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 75, parts: { contrib: 75 }, ref: 'P-0101' },
  };
}

let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const fixes = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/fixes/`)).map(([, f]) => f);
/** A fix as it was saved before 2.34.0 (askFix no longer asks for the one-admin kinds). */
const oldFix = (no, kind, data, key, email = B, name = 'Admin B', extra = {}) => {
  docs[`${S}/fixes/${no}`] = { no, kind, label: kind, data, key: `${kind}:${key}`, summary: key, reason: 'Asked before 2.34.0', status: 'to-check',
    askedBy: name, askedByEmail: email, askedSuper: false, at: new Date(), ...extra };
};

test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async () => {} };
  docs = world();
  env.db = memDb(docs);
});

test('2.34.0: risky undo and repair kinds still need a second admin; every other fix kind is one full admin', () => {
  assert.deepStrictEqual([...TWO_ADMIN_FIXES].sort(), ['askedDay', 'bankRepair', 'bookOut', 'closeMonth', 'earlyBack', 'earlyHelp', 'earlyMore', 'finalEarly', 'holdChain', 'joinFees', 'joinHand', 'kinTakeover', 'kinUndo', 'leftUndo', 'moveHelp', 'moveLine', 'otherCorrect', 'overBanked', 'reopenMonth', 'restorePayment', 'reversePayment', 'stopCall', 'takeCredit', 'tieBatch', 'tieLines', 'undoClosedPayment', 'undoOther', 'undoPayment', 'untieHand', 'usedLine', 'wait3From', 'waitFrom']);
  for (const k of TWO_ADMIN_FIXES) assert.ok(fixKinds().includes(k), `${k} is a registered fix`);
  assert.deepStrictEqual(fixKinds().filter((k) => !needsSecond(k)).sort(), ['closeRemove', 'fixProof', 'memberLeft', 'paidDate', 'undoCopies']);
});

for (const kind of TWO_ADMIN_FIXES) {
  test(`2.34.0: ${kind} still needs a second full admin; the admin who asked cannot approve it`, async () => {
    const r = await askFix(SID, ADMIN_B, { kind, data: { no: 'P-0101' }, key: 'P-0101', summary: 'P-0101', reason: 'Made-up reason', bp: 'BP-0042' });
    assert.deepStrictEqual([r.waiting, /^F-\d{4}$/.test(r.no)], [true, true]);
    assert.match(r.note, /approves it in Approvals/);
    const f = docs[`${S}/fixes/${r.no}`];
    assert.strictEqual(approveBlock(f, ADMIN_B), 'You asked for this yourself. A different full admin must approve it.');
    assert.strictEqual(approveBlock(f, { email: C }), '', 'a different full admin may');
    await assert.rejects(adminFixDecide(as(B, { no: r.no, decision: 'confirmed' })), /You asked for this yourself/);
    assert.strictEqual(docs[`${S}/fixes/${r.no}`].status, 'to-check', 'still waiting, nothing made');
    // Asked twice while one waits: refused.
    await assert.rejects(askFix(SID, { email: C, name: 'Admin C', role: 'full' }, { kind, data: {}, key: 'P-0101', summary: 'P-0101', reason: 'Again' }), /already waiting/);
  });
}

test('2.34.0: undoing a confirmed payment, through the real button, waits for a different full admin; the asker is refused', async () => {
  const r = await adminUndoPayment(as(B, { no: 'P-0101', reason: 'Recorded for the wrong member' }));
  assert.ok(r.waiting);
  assert.strictEqual(docs[`${S}/payments/P-0101`].status, 'confirmed', 'nothing undone yet');
  await assert.rejects(adminFixDecide(as(B, { no: r.no, decision: 'confirmed' })), /You asked for this yourself/);
  assert.strictEqual(docs[`${S}/payments/P-0101`].status, 'confirmed');
  const ok = await adminFixDecide(as(C, { no: r.no, decision: 'confirmed' }));
  assert.ok(ok.done);
  assert.deepStrictEqual([docs[`${S}/payments/P-0101`].status, docs[`${S}/payments/P-0101`].undoneBy], ['undone', 'Admin B, approved by Admin C']);
});

test('closed payment undo: verified earlier parts, second-admin approval, and reopen for amount correction', async () => {
  docs[`${S}/calls/L-0003`] = { id: 'L-0003', amount: 75, open: false, openedAt: at(-80), closedAt: at(-10) };
  docs[`${S}/calls/L-0004`] = { id: 'L-0004', amount: 75, open: false, openedAt: at(-70), closedAt: at(-10) };
  docs[`${S}/members/BP-0042`].calls = { 'L-0003': 'paid', 'L-0004': 'paid' };
  docs[`${S}/members/BP-0042`].credit = 10;
  docs[`${S}/payments/P-0765`] = {
    no: 'P-0765', bp: 'BP-0042', amount: 75, items: ['L-0003', 'L-0004'], paidOn: '2026-12-03',
    status: 'confirmed', decidedBy: 'Admin C', decidedAt: at(-1), receivedAt: at(-2),
    applied: { paid: ['L-0003', 'L-0004'], credit: 0, short: {}, took: { 'L-0003': 50, 'L-0004': 25 }, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } },
  };
  docs[`${S}/ledger/pay-P-0765`] = { id: 'pay-P-0765', dir: 'in', kind: 'payment', amount: 75, parts: { contrib: 75 }, ref: 'P-0765' };

  await assert.rejects(adminUndoClosedPayment(as(OWNER, { no: 'P-0765', reason: 'Undo to credit' })), /Undoing to credit was removed/);
  const preview = await adminUndoClosedPayment(as(OWNER, { no: 'P-0765', reopen: true, dryRun: true }));
  assert.deepStrictEqual(preview.dry.needsParts, [{ id: 'L-0003', full: 75 }, { id: 'L-0004', full: 75 }]);
  const partBefore = { 'L-0003': 25, 'L-0004': 50 };
  const asked = await adminUndoClosedPayment(as(OWNER, { no: 'P-0765', reopen: true, partBefore, reason: 'Correct amount from slip' }));
  assert.ok(asked.waiting);
  assert.deepStrictEqual(docs[`${S}/fixes/${asked.no}`].data.partBefore, partBefore);
  assert.strictEqual(docs[`${S}/payments/P-0765`].status, 'confirmed', 'asking does not change the payment');

  await assert.rejects(adminFixDecide(as(OWNER, { no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  await adminFixDecide(as(B, { no: asked.no, decision: 'confirmed' }));
  const p = docs[`${S}/payments/P-0765`], m = docs[`${S}/members/BP-0042`];
  assert.deepStrictEqual([p.status, p.round, p.applied, p.earlier[0].amount], ['to-check', 2, null, 75]);
  assert.deepStrictEqual([m.credit, m.part, m.calls], [10, partBefore, {}]);
  assert.deepStrictEqual([docs[`${S}/ledger/pay-P-0765`].amount, docs[`${S}/ledger/pay-P-0765-undo`].amount], [75, -75]);

  const fixed = await adminFixAmount(as(C, { no: 'P-0765', amount: 80 }));
  assert.strictEqual(fixed.amount, 80);
  assert.deepStrictEqual([docs[`${S}/payments/P-0765`].status, docs[`${S}/payments/P-0765`].amount], ['to-check', 80]);
});

test('2.34.0: a cellphone change (member or next of kin) still needs a different full admin; the asker is refused', async () => {
  for (const who of ['main', 'k1']) {
    const m = structuredClone(docs[`${S}/members/BP-0042`]);
    const r = await askCellChange(SID, ADMIN_B, m, { who, to: '0821111111' });
    await assert.rejects(adminCellDecide(as(B, { no: r.no, decision: 'confirmed' })), /You asked for this change yourself/);
    assert.strictEqual(docs[`${S}/cellChanges/${r.no}`].status, 'to-check');
    await adminCellDecide(as(C, { no: r.no, decision: 'confirmed' }));
    assert.strictEqual(docs[`${S}/cellChanges/${r.no}`].status, 'confirmed');
  }
  const m = docs[`${S}/members/BP-0042`];
  assert.deepStrictEqual([m.cell, m.family[0].cell], ['0821111111', '0821111111']);
});

test('2.34.0: the one-admin kinds are no longer asked of a second admin', async () => {
  for (const kind of ['undoCopies', 'closeRemove', 'memberLeft', 'paidDate', 'fixProof']) {
    await assert.rejects(askFix(SID, ADMIN_B, { kind, data: {}, key: 'x', summary: 'x', reason: 'Made-up reason' }), /no longer needs a second admin/, kind);
  }
  assert.deepStrictEqual(fixes(), []);
});

test('2.34.0: a one-admin fix already waiting from before is approved by any full admin, the one who asked included', async () => {
  oldFix('F-0001', 'memberLeft', { bp: 'BP-0043', reason: 'Moved away, asked to leave' }, 'BP-0043', B, 'Admin B', { bp: 'BP-0043' });
  assert.strictEqual(approveBlock(docs[`${S}/fixes/F-0001`], ADMIN_B), '');
  // The one-admin button refuses while it waits, so it is never done twice.
  await assert.rejects(adminMember(as(C, { op: 'left', bp: 'BP-0043', data: { reason: 'Moved away' } })), /already asked before and is waiting in Approvals, Confirm with one tap \(F-0001\)/);
  const r = await adminFixDecide(as(B, { no: 'F-0001', decision: 'confirmed' }));
  assert.ok(r.done);
  assert.deepStrictEqual([docs[`${S}/members/BP-0043`].status, docs[`${S}/fixes/F-0001`].status], ['left', 'done']);
  // Still never for the approver's own membership.
  oldFix('F-0002', 'memberLeft', { bp: 'BP-0042', reason: 'Made-up' }, 'BP-0042', OWNER, 'Owner Person', { bp: 'BP-0042' });
  docs[`${S}/admins/${C}`].bp = 'BP-0042';
  await assert.rejects(adminFixDecide(as(C, { no: 'F-0002', decision: 'confirmed' })), /own membership/);
  // Still at most 7 days old.
  oldFix('F-0003', 'memberLeft', { bp: 'BP-0042', reason: 'Made-up' }, 'BP-0042x', B, 'Admin B', { bp: 'BP-0042', at: new Date(Date.now() - 8 * 864e5) });
  await assert.rejects(adminFixDecide(as(B, { no: 'F-0003', decision: 'confirmed' })), /more than 7 days ago/);
});

test('2.34.0: marking a member as left is one full admin with a reason, logged; never their own membership', async () => {
  await assert.rejects(adminMember(as(B, { op: 'left', bp: 'BP-0043', data: { reason: 'no' } })), /Please give a reason/);
  assert.strictEqual(docs[`${S}/members/BP-0043`].status, 'active');
  await adminMember(as(B, { op: 'left', bp: 'BP-0043', data: { reason: 'Moved away, asked to leave' } }));
  assert.strictEqual(docs[`${S}/members/BP-0043`].status, 'left');
  assert.deepStrictEqual(fixes(), [], 'nothing waits for a second admin');
  docs[`${S}/admins/${C}`].bp = 'BP-0042';
  await assert.rejects(adminMember(as(C, { op: 'left', bp: 'BP-0042', data: { reason: 'Made-up reason' } })), /own membership/);
  assert.strictEqual(docs[`${S}/members/BP-0042`].status, 'active');
});

test('2.55.1: taking credit off needs a different full admin: Check, send for approval with why, then approved; the checks stay', async () => {
  await assert.rejects(adminAddCredit(as(B, { bp: 'BP-0042', amount: 20, reason: 'Paid twice' })), /recorded as a payment/, 'adding credit is refused as before');
  await assert.rejects(adminAddCredit(as(B, { bp: 'BP-0042', amount: -60, reason: 'Added by mistake' })), /only has R50 credit/);
  await assert.rejects(adminAddCredit(as(B, { bp: 'BP-0042', amount: -20, reason: 'no' })), /Say why/);
  // Check: what it would change, nothing saved.
  const ck = await adminAddCredit(as(B, { bp: 'BP-0042', amount: -20, reason: 'Added by mistake', dryRun: true }));
  assert.deepStrictEqual(ck.dry, { bp: 'BP-0042', amount: 20, credit: 50, after: 30 });
  assert.deepStrictEqual([fixes(), docs[`${S}/members/BP-0042`].credit], [[], 50]);
  // Send for approval: nothing changes yet.
  const r = await adminAddCredit(as(B, { bp: 'BP-0042', amount: -20, reason: 'Added by mistake' }));
  assert.deepStrictEqual([r.waiting, /^F-\d{4}$/.test(r.no), docs[`${S}/members/BP-0042`].credit], [true, true, 50]);
  const f = docs[`${S}/fixes/${r.no}`];
  assert.deepStrictEqual([f.kind, f.bp, f.status, f.data.amount], ['takeCredit', 'BP-0042', 'to-check', -20]);
  await assert.rejects(adminAddCredit(as(C, { bp: 'BP-0042', amount: -10, reason: 'Added by mistake' })), /already waiting/, 'one at a time per member');
  // The admin who asked cannot approve it; a different full admin can.
  await assert.rejects(adminFixDecide(as(B, { no: r.no, decision: 'confirmed' })), /You asked for this yourself/);
  assert.strictEqual(docs[`${S}/members/BP-0042`].credit, 50);
  const ok = await adminFixDecide(as(C, { no: r.no, decision: 'confirmed' }));
  assert.deepStrictEqual([ok.done, ok.result.credit, docs[`${S}/members/BP-0042`].credit], [true, 30, 30]);
  const k = docs[`${S}/creditChanges/${ok.result.no}`];
  assert.deepStrictEqual([k.status, k.amount, k.recordedByEmail, k.decidedByEmail, k.twoAdmins], ['confirmed', -20, B, C, true]);
  const line = docs[`${S}/members/BP-0042`].creditLog.at(-1);
  assert.deepStrictEqual([line.amount, line.reason, line.by], [-20, 'Added by mistake', 'Admin B, approved by Admin C']);
  // Never for your own membership, asking or approving.
  docs[`${S}/admins/${C}`].bp = 'BP-0042';
  await assert.rejects(adminAddCredit(as(C, { bp: 'BP-0042', amount: -10, reason: 'Added by mistake' })), /own membership/);
  const again = await adminAddCredit(as(B, { bp: 'BP-0042', amount: -10, reason: 'Added by mistake' }));
  await assert.rejects(adminFixDecide(as(C, { no: again.no, decision: 'confirmed' })), /own membership/);
  assert.strictEqual(docs[`${S}/members/BP-0042`].credit, 30);
  // Checked again when approved: the credit went down meanwhile.
  docs[`${S}/members/BP-0042`].credit = 5;
  await assert.rejects(adminFixDecide(as(OWNER, { no: again.no, decision: 'confirmed' })), /only has R5 credit now/);
  assert.strictEqual(docs[`${S}/members/BP-0042`].credit, 5);
});

test('2.34.0: a credit change asked before is confirmed by any full admin, the one who asked included', async () => {
  docs[`${S}/creditChanges/K-0001`] = { no: 'K-0001', bp: 'BP-0042', amount: -10, reason: 'Added by mistake', status: 'to-check', recordedBy: 'Admin B', recordedByEmail: B, at: new Date() };
  await adminCreditDecide(as(B, { no: 'K-0001', decision: 'confirmed' }));
  assert.deepStrictEqual([docs[`${S}/creditChanges/K-0001`].status, docs[`${S}/members/BP-0042`].credit], ['confirmed', 40]);
  await assert.rejects(adminCreditDecide(as(C, { no: 'K-0001', decision: 'confirmed' })), /already dealt with/);
});

test('2.34.0: a paid date is corrected at once by the super admin, with a reason; still a correction entry, never an edit', async () => {
  const before = structuredClone(docs[`${S}/ledger/pay-P-0101`]);
  const r = await adminFixPaidDate(as(OWNER, { no: 'P-0101', paidOn: '2026-12-02', reason: 'Bank statement says 2 Dec' }));
  assert.deepStrictEqual([r.ok, r.was, r.paidOn, docs[`${S}/payments/P-0101`].paidOn], [true, '2026-12-03', '2026-12-02', '2026-12-02']);
  assert.deepStrictEqual(docs[`${S}/ledger/pay-P-0101`], before, 'the payment\'s own entry is never edited');
  const fixed = Object.entries(docs).filter(([p]) => p.startsWith(`${S}/ledger/`) && p !== `${S}/ledger/pay-P-0101`).map(([, e]) => e);
  assert.strictEqual(fixed.length, 1, 'one correction entry');
  assert.deepStrictEqual(fixes(), []);
  // Not while one asked before 2.34.0 waits for the same payment.
  oldFix('F-0001', 'paidDate', { no: 'P-0101', paidOn: '2026-12-01', reason: 'Made-up' }, 'P-0101');
  await assert.rejects(adminFixPaidDate(as(OWNER, { no: 'P-0101', paidOn: '2026-12-01', reason: 'Bank statement' })), /waiting in Approvals, Confirm with one tap \(F-0001\)/);
});

test('2.34.0: To do no longer gets the warnings (Check these is gone); the member page still reads them', async () => {
  docs[`${S}/flags/x1`] = { id: 'x1', bp: 'BP-0042', kind: 'deathSoonAfterHold', status: 'open' };
  const r = await adminTodoMore(as(B, {}));
  assert.deepStrictEqual(Object.keys(r).sort(), ['extra', 'holds', 'kin', 'payerLinks', 'payerTidy', 'remind', 'remindScore'], '2.51.0: holds; 2.36.0: payerTidy, the counts for the one-tap tidy; 2.77.0: remindScore');
});
