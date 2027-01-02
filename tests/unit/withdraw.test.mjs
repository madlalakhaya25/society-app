// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.82.0, "Withdraw my recording": the admin who recorded a payment withdraws it while it still waits for its first check. Only that
// admin (a payment Claude recorded for an admin is that admin's), never Claude, never a view as a member; never once decided. The
// member never sees it, nothing counts it, its bank line is free again, and the log says who, when and why.
// Checked with the server's own code and the small in-memory store (memdb.mjs). Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminRecordFromStatement, adminRecordCash, adminDecidePayment, adminDepositAssign } from '../../supabase/functions/api/lib/adminpay.js';
import { adminWithdrawPayment, bankUndo } from '../../supabase/functions/api/lib/withdraw.js';
import { withdrawBlock, WITHDRAW_MIN, WITHDRAW_SOURCES, CASH_SLIP_NO } from '../../supabase/functions/api/lib/claim.js';
import { read } from '../../supabase/functions/api/lib/reads.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { weekNumbers, weekText } from '../../supabase/functions/api/lib/week.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
const member = (bp) => ({ bp, name: 'Made', surname: `Up${bp.slice(-1)}`, status: 'active', joinedAt: t('2026-10-01'), credit: 0, creditLog: [], calls: {}, regFee: { status: 'paid' } });
const WHY = 'Copy of credit I added by hand';
let docs;
const pay = (no) => docs[`${S}/payments/${no}`];
const logs = (action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
test.beforeEach(() => {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one', { super: true }), [`${S}/admins/two@test.local`]: adm('two'),
    [`${S}/admins/look@test.local`]: adm('look', { role: 'view' }),
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0001`]: member('BP-0001'), [`${S}/members/BP-0002`]: member('BP-0002'),
  };
  env.db = memDb(docs);
});
const fromLine = (who, bp, amount, d, extra) => adminRecordFromStatement(as(who, { bp, amount, date: d, line: `${d} PAYMENT RECEIVED ${bp.replace('-', '')} INVENTED ${amount}.00`, ...extra }));

/* ---------------- who may, and when (claim.js withdrawBlock, shared with the admin page) ---------------- */

test('only the admin who recorded it, only while it waits for its first check', () => {
  const p = { no: 'P-0101', status: 'to-check', recordedBy: 'one@test.local', source: 'statement' };
  assert.strictEqual(withdrawBlock('one@test.local', p), '');
  assert.strictEqual(withdrawBlock('ONE@test.local', p), '', 'the same email in any case');
  assert.match(withdrawBlock('two@test.local', p), /Only the admin who recorded P-0101 can withdraw it\. If it is wrong, a different admin rejects it\./);
  assert.match(withdrawBlock('one@test.local', { no: 'P-0102', status: 'to-check' }), /Only the admin who recorded/, "a member's own upload: nobody withdraws it");
  assert.match(withdrawBlock('', p), /Only the admin who recorded/);
  // Claude recorded it for the owner: it is the owner's (as for the two-admin rule), never another admin's.
  const byClaude = { ...p, recordedByName: 'Claude for Admin one', recordedVia: ROBOT_EMAIL };
  assert.strictEqual(withdrawBlock('one@test.local', byClaude), '');
  assert.match(withdrawBlock('two@test.local', byClaude), /Only the admin who recorded/);
  for (const s of ['confirmed', 'rejected', 'undone']) assert.match(withdrawBlock('one@test.local', { ...p, status: s }), /Only a payment still waiting for its first check can be withdrawn/, s);
  assert.match(withdrawBlock('one@test.local', { ...p, status: 'withdrawn' }), /already withdrawn/);
  // Decided before and sent back (re-opened, restored, a second round): a different admin rejects it.
  for (const extra of [{ reopened: { byEmail: 'two@test.local' } }, { decidedAt: t('2026-12-20') }, { undoneAt: t('2026-12-20') }, { restored: true }, { round: 2 }, { earlier: [{ status: 'confirmed' }] }])
    assert.match(withdrawBlock('one@test.local', { ...p, ...extra }), /decided before and sent back/, JSON.stringify(extra));
  assert.match(withdrawBlock('one@test.local', { ...p, applied: { paid: ['L-0001'] } }), /already counted/);
  assert.match(withdrawBlock('one@test.local', { ...p, early: { amount: 75 } }), /early help/);
  assert.strictEqual(withdrawBlock('one@test.local', undefined), 'Payment not found.');
  assert.strictEqual(WITHDRAW_MIN, 10);
  // The review of #324: only a recording from a bank record. Cash given to an admin and a slip sent to an admin are never withdrawn
  // (one admin could make the member's proof or cash vanish), nor an older payment with no source, nor one a different admin added
  // a proof to (it may be the member's slip). A proof the recorder added (Claude's picture of the line, for them) does not stop it.
  assert.deepStrictEqual(WITHDRAW_SOURCES, ['statement', 'deposit']);
  assert.strictEqual(CASH_SLIP_NO, 'Cash and slips must be rejected by a different admin.');
  for (const source of ['statement', 'deposit']) assert.strictEqual(withdrawBlock('one@test.local', { ...p, source }), '', source);
  for (const source of ['cash', 'proof', '', undefined, 'other']) assert.strictEqual(withdrawBlock('one@test.local', { ...p, source }), CASH_SLIP_NO, String(source));
  assert.strictEqual(withdrawBlock('one@test.local', { ...p, proofAddedBy: 'Admin two', proofAddedByEmail: 'two@test.local' }), CASH_SLIP_NO);
  assert.strictEqual(withdrawBlock('one@test.local', { ...p, proofAddedBy: 'Claude for Admin one', proofAddedByEmail: 'one@test.local', proofAddedVia: ROBOT_EMAIL }), '');
  // The page and the server share the rule, word for word (copies.test.mjs checks the whole file).
  assert.strictEqual(src('web/admin/claim.js'), src('supabase/functions/api/lib/claim.js'));
});

/* ---------------- the bank records (pure) ---------------- */

test('its bank line is free again; a line split with others, a cash batch or a fix waiting stops it', () => {
  const dep = (id, extra) => ({ id, payNo: 'P-0101', status: 'assigned', bp: 'BP-0001', ...extra });
  const line = 'line' + 'a'.repeat(24);
  assert.deepStrictEqual(bankUndo('P-0101', { deposits: [dep(line)] }), { drop: [line], reopen: [], untie: [], unsuggest: [] }, 'recorded from the statement: its record goes');
  assert.deepStrictEqual(bankUndo('P-0101', { deposits: [dep('hand1', { before: ['P-0050'] })] }).reopen, [{ id: 'hand1', before: ['P-0050', 'P-0101'] }], 'added by hand: back on the list');
  assert.deepStrictEqual(bankUndo('P-0101', { ties: [{ key: 'L1', payNos: ['P-0101'], how: 'group' }] }).untie, ['L1'], 'recorded as one payment: the tie goes');
  assert.deepStrictEqual(bankUndo('P-0101', { lines: [{ key: 'L2', suggest: { payNos: ['P-0101'] } }, { key: 'L3', suggest: { payNos: ['P-0200'] } }] }).unsuggest, ['L2']);
  assert.match(bankUndo('P-0101', { ties: [{ key: 'L1', payNos: ['P-0101', 'P-0102'], how: 'split' }] }).stop, /split/);
  assert.match(bankUndo('P-0101', { ties: [{ key: 'L1', payNos: ['P-0101'], how: 'admins' }] }).stop, /A different admin must reject it instead/);
  assert.match(bankUndo('P-0101', { batch: 'C-0004' }).stop, /cash batch C-0004/);
  assert.match(bankUndo('P-0101', { fixes: [{ status: 'to-check', plan: { pays: ['P-0101'] } }] }).stop, /fix waiting for a second admin/);
  assert.strictEqual(bankUndo('P-0101', { fixes: [{ status: 'to-check', plan: { pays: ['P-01011'] } }] }).stop, undefined, 'another number is not this one');
  assert.match(bankUndo('P-0101', { deposits: [dep(line, { alsoPays: ['P-0090'] })] }).stop, /also pays P-0090/);
});

/* ---------------- the server ---------------- */

test('recorded from the statement, withdrawn by the one who recorded it: gone for the member, the line free, the log says why', async () => {
  const r = await fromLine('one', 'BP-0001', 75, '2026-12-03');
  const no = r.payNo;
  const depPath = Object.keys(docs).find((p) => p.startsWith(`${S}/deposits/line`));
  assert.ok(depPath && docs[depPath].payNo === no);
  // Not another admin, not a view-only admin, not Claude; a reason of at least 10 letters.
  await assert.rejects(adminWithdrawPayment(as('two', { no, why: WHY })), /Only the admin who recorded/);
  await assert.rejects(adminWithdrawPayment(as('look', { no, why: WHY })), { code: 'permission-denied' });
  await assert.rejects(adminWithdrawPayment({ auth: { token: { robot: true, email: ROBOT_EMAIL } }, data: { sid: SID, no, why: WHY } }), { code: 'permission-denied' });
  await assert.rejects(adminWithdrawPayment(as('one', { no, why: 'mistake' })), /at least 10 letters/);
  assert.strictEqual(pay(no).status, 'to-check', 'nothing changed');

  const out = await adminWithdrawPayment(as('one', { no, why: WHY }));
  assert.deepStrictEqual(out, { ok: true, freed: 1 });
  const p = pay(no);
  assert.strictEqual(p.status, 'withdrawn');
  assert.strictEqual(p.withdrawn.by, 'Admin one'); assert.strictEqual(p.withdrawn.byEmail, 'one@test.local'); assert.strictEqual(p.withdrawn.why, WHY);
  assert.ok(p.withdrawn.at instanceof Date);
  assert.strictEqual(p.withdrawn.deposits[0].payNo, no, 'a copy of the deposit record is kept on the payment');
  assert.ok(!(depPath in docs), 'the deposit record made from the line is gone');
  assert.ok(!p.applied, 'nothing was counted');
  const m = docs[`${S}/members/BP-0001`];
  assert.deepStrictEqual([m.credit, m.calls], [0, {}]);
  // The log: who, what and why (2.64.0: every change is logged).
  const [l] = logs('Payment withdrawn');
  assert.ok(l, 'logged');
  assert.strictEqual(l.details, `${no} BP-0001 R75, recorded by Admin one: ${WHY} · its bank line is free again`);
  assert.deepStrictEqual([l.admin, l.email], ['Admin one', 'one@test.local']);

  // Withdrawn once: not again, not confirmed by another admin, not rejected.
  await assert.rejects(adminWithdrawPayment(as('one', { no, why: WHY })), /already withdrawn/);
  await assert.rejects(adminDecidePayment(as('two', { no, decision: 'confirmed' })));
  assert.strictEqual(pay(no).status, 'withdrawn');

  // The same bank line can be recorded again (for the right member, or by another admin).
  const again = await fromLine('two', 'BP-0001', 75, '2026-12-03');
  assert.notStrictEqual(again.payNo, no);
  assert.strictEqual(pay(again.payNo).status, 'to-check');
});

test('after a confirm or a reject it cannot be withdrawn; Claude\'s recording for the owner is the owner\'s to withdraw', async () => {
  const a = await adminRecordCash(as('one', { bp: 'BP-0002', amount: 75, paidOn: '2026-12-04', method: 'Cash to an admin' }));
  await adminDecidePayment(as('two', { no: a.payNo, decision: 'confirmed' }));
  await assert.rejects(adminWithdrawPayment(as('one', { no: a.payNo, why: WHY })), /is confirmed\. Only a payment still waiting/);
  const b = await adminRecordCash(as('one', { bp: 'BP-0002', amount: 80, paidOn: '2026-12-05', method: 'Cash to an admin', allowDup: true }));
  await adminDecidePayment(as('two', { no: b.payNo, decision: 'rejected', reason: 'Not on the statement' }));
  await assert.rejects(adminWithdrawPayment(as('one', { no: b.payNo, why: WHY })), /is rejected/);
  // Cash and a slip sent to an admin, still waiting: never withdrawn, a different admin rejects them.
  const cash = await adminRecordCash(as('one', { bp: 'BP-0002', amount: 90, paidOn: '2026-12-06', method: 'Cash to an admin', allowDup: true }));
  // A slip sent to an admin (adminRecordCash with a file, source 'proof'), as saved: the store for files is not in these tests.
  docs[`${S}/payments/P-0940`] = { no: 'P-0940', bp: 'BP-0002', amount: 95, status: 'to-check', recordedBy: 'one@test.local', recordedByName: 'Admin one', source: 'proof', file: 'slips/P-0940.pdf' };
  const slip = { payNo: 'P-0940' };
  assert.deepStrictEqual([pay(cash.payNo).source, pay(slip.payNo).source], ['cash', 'proof']);
  for (const x of [cash, slip]) {
    await assert.rejects(adminWithdrawPayment(as('one', { no: x.payNo, why: WHY })), { message: 'Cash and slips must be rejected by a different admin.' });
    assert.strictEqual(pay(x.payNo).status, 'to-check');
  }
  // As Claude records it for the owner (asAdmin: email the owner's, via Claude).
  docs[`${S}/payments/P-0950`] = { no: 'P-0950', bp: 'BP-0001', amount: 65, status: 'to-check', recordedBy: 'one@test.local', recordedByName: 'Claude for Admin one', recordedVia: ROBOT_EMAIL, items: ['REG'], source: 'statement',
    proofAddedBy: 'Claude for Admin one', proofAddedByEmail: 'one@test.local', proofAddedVia: ROBOT_EMAIL }; // Claude's picture of the statement line
  await assert.rejects(adminWithdrawPayment(as('two', { no: 'P-0950', why: WHY })), /Only the admin who recorded/);
  await adminWithdrawPayment(as('one', { no: 'P-0950', why: WHY }));
  assert.strictEqual(pay('P-0950').status, 'withdrawn');
  assert.match(logs('Payment withdrawn')[0].details, /^P-0950 BP-0001 R65, recorded by Claude for Admin one: /);
  // Another admin has it open to decide (claim.js): not while they hold it.
  docs[`${S}/payments/P-0951`] = { no: 'P-0951', bp: 'BP-0001', amount: 75, status: 'to-check', recordedBy: 'one@test.local', source: 'statement', checking: { email: 'two@test.local', name: 'Admin two', at: new Date() } };
  await assert.rejects(adminWithdrawPayment(as('one', { no: 'P-0951', why: WHY })));
  assert.strictEqual(pay('P-0951').status, 'to-check');
});

test('a deposit added by hand and linked: withdrawn, it is back on the list as before it was linked', async () => {
  const id = 'hand0001'; // typed by hand before 2.92.8 (made up)
  docs[`${S}/deposits/${id}`] = { id, date: '2026-12-08', desc: 'CASH DEPOSIT INVENTED', amount: 75, status: 'open', addedBy: 'Admin two' };
  const r = await adminDepositAssign(as('one', { id, bp: 'BP-0002' }));
  const no = r.payNo || r.no;
  assert.strictEqual(pay(no).source, 'deposit');
  assert.strictEqual(docs[`${S}/deposits/${id}`].payNo, no);
  assert.deepStrictEqual(await adminWithdrawPayment(as('one', { no, why: WHY })), { ok: true, freed: 1 });
  const d = docs[`${S}/deposits/${id}`];
  assert.deepStrictEqual([d.status, d.bp, d.payNo, d.by, d.decidedAt, d.second, d.before], ['open', '', '', '', null, null, [no]]);
  assert.strictEqual(pay(no).withdrawn.deposits[0].by, 'Admin one', 'who linked it is kept in the copy on the payment');
  // It can be linked again, to the right member.
  const again = await adminDepositAssign(as('two', { id, bp: 'BP-0001' }));
  assert.strictEqual(docs[`${S}/deposits/${id}`].payNo, again.payNo || again.no);
});

test('the bank records are read again in the save itself', () => {
  const w = src('supabase/functions/api/lib/withdraw.js');
  const save = w.slice(w.indexOf('await withMember('));
  assert.match(save, /const r = await recordsOf\(sid, tx, p\);/, 'read with the save itself (2.102.0: one function, also for linking a slip)');
  assert.match(save, /where\('payNo', '==', no\)/, 'the deposits naming it, on every try of the save');
  assert.match(save, /all\(sid, 'statementLines', 'key'\)/, 'the ties naming it');
  assert.match(save, /await tx\.getAll\(batchRef, \.\.\.deposits\.map/, 'each one found is read in the transaction');
});

test('the member never sees a withdrawn payment: not in their list, not read alone', async () => {
  docs[`${S}/payments/P-0960`] = { no: 'P-0960', bp: 'BP-0001', amount: 75, status: 'withdrawn', withdrawn: { by: 'Admin one', why: WHY } };
  docs[`${S}/payments/P-0961`] = { no: 'P-0961', bp: 'BP-0001', amount: 75, status: 'rejected' };
  docs[`${S}/payments/P-0962`] = { no: 'P-0962', bp: 'BP-0001', amount: 75, status: 'confirmed' };
  const me = { role: 'member', sid: SID, bp: 'BP-0001' };
  const list = await read(me, { parent: `${S}/payments`, where: [['bp', '==', 'BP-0001']] });
  assert.deepStrictEqual(list.docs.map((d) => d.id).sort(), ['P-0961', 'P-0962']);
  assert.deepStrictEqual(await read(me, { path: `${S}/payments/P-0960` }), { exists: false, data: null });
  // A full admin still sees it, with who withdrew it and why.
  const admin = { email: 'two@test.local', email_verified: true };
  const seen = await read(admin, { path: `${S}/payments/P-0960` });
  assert.strictEqual(seen.data.status, 'withdrawn');
  // The member page filters it too, in case an older server sends it.
  assert.match(src('web/member/app.js'), /payments: mine\.docs\.map\(\(d\) => d\.data\(\)\)\.filter\(\(x\) => x\.status !== 'withdrawn'\)/);
});

test('possible doubles, the same slip and This week leave it out; This week lists it for the admins', () => {
  const now = Date.parse('2026-12-24T10:00:00Z');
  const p = { no: 'P-0970', bp: 'BP-0001', amount: 75, receivedAt: new Date(now), paidOn: '2026-12-23' };
  const gone = { no: 'P-0971', bp: 'BP-0001', amount: 75, receivedAt: new Date(now - 36e5), paidOn: '2026-12-23', status: 'withdrawn', proofRead: { amounts: [75], dates: ['2026-12-23'], times: ['10:01'] },
    withdrawn: { by: 'Admin one', byEmail: 'one@test.local', at: new Date(now - 6e5), why: WHY } };
  assert.deepStrictEqual(rules.possibleDoubles(p, [gone]), []);
  assert.deepStrictEqual(rules.possibleDoubles(p, [{ ...gone, status: 'to-check' }]).map((x) => x.no), ['P-0971'], 'one still waiting is a possible double');
  assert.deepStrictEqual(rules.sameSlip('P-0970', { amounts: [75], dates: ['2026-12-23'], times: ['10:01'] }, [gone]), []);
  const w = weekNumbers({ payments: [gone, { ...p, status: 'to-check' }], now });
  assert.deepStrictEqual(w.withdrawn, [{ no: 'P-0971', bp: 'BP-0001', amount: 75, by: 'Admin one', why: WHY, at: now - 6e5 }]);
  assert.strictEqual(w.waiting.n, 1, 'not waiting');
  assert.strictEqual(w.moneyIn, 0, 'not money in');
  const text = weekText(w, 'Demo');
  assert.match(text, /Recordings withdrawn by the admin who made them: 1\./);
  assert.doesNotMatch(text, /Copy of credit|BP-0001|Admin one/, 'the WhatsApp summary has a count only');
});

test('every reader that counts, matches or shows payments leaves a withdrawn one out', () => {
  const lib = (f) => src(`supabase/functions/api/lib/${f}`);
  // Readers that used to leave out only rejected and undone payments now leave out withdrawn ones too.
  assert.match(lib('rules.js'), /const GONE = \['rejected', 'undone', 'withdrawn'\];/);
  assert.match(lib('member.js'), /\['rejected', 'undone', 'withdrawn'\]\.includes\(x\.status\)/);
  assert.strictEqual((lib('adminpay.js').match(/'withdrawn'/g) || []).length >= 4, true, 'same proof twice, same money, a line held');
  for (const f of ['adminsuper.js', 'buddy.js', 'checks.js', 'payhistory.js', 'usage.js', 'messages.js', 'bankgap.js', 'moneycases.js', 'week.js'])
    assert.match(lib(f), /withdrawn/, f);
  // The rest count only payments waiting or confirmed (read by status), so a withdrawn one is never in them.
  assert.match(lib('money.js'), /'confirmed'/);
  // Only a full admin, never Claude: the robot's list does not have it, and a view as a member refuses every change.
  assert.match(lib('withdraw.js'), /asAdmin\(req, sid, \{ full: true \}\)/);
  assert.doesNotMatch(lib('robot.js'), /adminWithdrawPayment/);
  assert.doesNotMatch(lib('app.js').match(/const VIEW_CALLS = new Set\(\[[^\]]+\]\)/)[0], /adminWithdrawPayment/);
  assert.match(lib('app.js'), /adminWithdrawPayment: admin\.adminWithdrawPayment,/);
  // The admin page: the button only on one's own recording still waiting, with a reason asked first.
  const items = src('web/admin/todoitems.js');
  assert.match(items, /export const canWithdraw = \(x\) => full\(\) && !!\(S\.me && S\.me\.email\) && !withdrawBlock\(S\.me\.email, x\);/);
  assert.match(items, /run\('adminWithdrawPayment', \{ no: x\.no, why, /);
  // 2.93.0 (fewer money tools): inside the Reject box, only on one's own recording (canWithdraw), with why of at least WITHDRAW_MIN letters.
  assert.match(items, /export const MISTAKE = 'I recorded this by mistake \(only the recorder; the member sees nothing; the bank line is freed\)';/);
  assert.match(items, /mine = !later && !!x && canWithdraw\(x\)/);
  assert.match(items, /if \(w\.length < WITHDRAW_MIN\) \{ err\(/);
  assert.doesNotMatch(items, /data-withdraw=|Do it by hand instead/);
  assert.match(src('web/admin/todo.js'), /if \(got\.withdraw\) return withdrawSend\(x, got\.withdraw, got\.sameAs\)/);
  assert.match(src('web/admin/members.js'), /return withdrawnWho\(p\);/); // 2.128.0: its words are in saywhy.js (saywhy.test.mjs)
  assert.match(src('web/admin/week.js'), /Recordings withdrawn: \$\{list\.length\}/);
});
