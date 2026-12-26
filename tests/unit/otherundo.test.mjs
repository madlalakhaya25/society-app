// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.1, undo confirmed other money (otherundo.js, adminotherundo.js): a full admin asks with a reason, a different full admin approves in
// To do (fixes.js, kind undoOther), or a super admin alone while "Super admin confirms alone" is on. The record stays (undone), a new entry
// takes the money back out, the ledger check and the nightly "ledger" check still pass, the totals and Bank and fixes add up. Refused for
// money booked from a bank line or corrected there, for money not confirmed, and for Claude (the robot). Every number is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { adminFixDecide, TWO_ADMIN_FIXES } from '../../supabase/functions/api/lib/fixes.js';
import { adminOtherUndo } from '../../supabase/functions/api/lib/adminotherundo.js';
import { adminLedger } from '../../supabase/functions/api/lib/money.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import { CHECKS } from '../../supabase/functions/api/lib/nightcheck.js';
import { bankGap } from '../../supabase/functions/api/lib/bankgap.js';
import { undoWhyOf, undoOtherBlock, KIND, undoSummary, bankTie, bankNote, bankBlock, dayText } from '../../supabase/functions/api/lib/otherundo.js';
import { rand } from '../../supabase/functions/api/lib/fmt.js';
import { aloneFix } from '../../supabase/functions/api/lib/alone.js';
import { undoWhyError } from '../../web/admin/otherwhy.js';
import { REASONS } from '../../web/admin/reasons.js';
import { TWO_ADMIN_FIXES as SITE_FIXES } from '../../web/admin/adminnav.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
const other = (no, extra) => ({ no, dir: 'out', amount: 7.5, day: '2026-12-08', reason: 'Bank charges', bankRef: 'FEE 1', status: 'confirmed', recordedBy: 'Admin a', recordedByEmail: 'a@test.local', decidedBy: 'Admin b', ...extra });
const entry = (o) => ledger.otherEntry(o, { by: 'Admin b', byEmail: 'b@test.local', at: t('2026-12-09') });
let docs;
function world() {
  const os = [other('M-0001'), other('M-0002', { status: 'to-check' }), other('M-0003', { dir: 'in', amount: 12, reason: 'Bank interest', line: 'L00000000000000aa', prop: 'Q-0007' }),
    other('M-0004', { amount: 40, amountNow: 0, fixes: [{ what: 'recorded twice', was: 40, now: 0 }] }), other('M-0005', { dir: 'in', amount: 150, reason: 'A gift to the fund' })];
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true, bp: 'BP-0009' }),
    [`${S}/admins/a@test.local`]: adm('a'), [`${S}/admins/b@test.local`]: adm('b'), [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    [`${S}/stats/roster`]: { list: [] },
  };
  for (const o of os) {
    docs[`${S}/others/${o.no}`] = o;
    if (o.status === 'confirmed') docs[`${S}/ledger/${ledger.otherEntryId(o.no)}`] = entry(o);
  }
  // M-0004 was taken back out in full in Bank and fixes (otherCorrect).
  docs[`${S}/ledger/${ledger.otherFixEntryId('M-0004', 1)}`] = ledger.otherFixEntry(os[3], { n: 1, change: -40, now: 0, was: 40, how: 'reject', reason: 'Recorded twice', by: 'Admin a', at: t('2026-12-10') });
  env.db = memDb(docs);
}
const on = () => { docs[S].superAlone = { on: true, by: 'Admin owner', at: new Date() }; };
const o = (no) => docs[`${S}/others/${no}`];
const logs = (action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
const entries = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/ledger/`)).map(([, d]) => d);
const others = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/others/`)).map(([, d]) => d);
const nightLedger = () => CHECKS.find((c) => c.id === 'ledger').run({ ledger: entries(), payments: [], requests: [], others: others(), members: [], outBookings: [] });
const WHY = 'Recorded twice: the same bank charge as M-0005';

test('undoOther is a two-admin fix on the server and the admin site, and a super admin may confirm it alone', () => {
  assert.ok(TWO_ADMIN_FIXES.includes(KIND) && SITE_FIXES.includes(KIND));
  assert.ok(aloneFix(KIND), 'not one of the kinds that always keep two people');
  assert.ok(REASONS.undoOther.length >= 3 && REASONS.undoOther.length <= 6);
});

test('the reason: 3 to 160 letters, never a number of 9 or more digits; the page says the same as the server', () => {
  for (const [v, ok] of [['ab', false], ['Recorded twice', true], ['x'.repeat(161), false], ['x'.repeat(160), true], ['Call 082 555 0123 first', false], ['Account 1234567890', false], ['Paid on 12345678 ref', true]]) {
    assert.strictEqual(!undoWhyOf(v).error, ok, v);
    assert.strictEqual(!undoWhyError(v), ok, `page: ${v}`);
  }
});

test('ask, then a different full admin approves: undone (by, at, reason), a new entry takes it out, the totals and both ledger checks agree', async () => {
  world();
  const before = ledger.ledgerTotals(entries());
  assert.deepStrictEqual(nightLedger(), [], 'the ledger matches before');
  const r = await adminOtherUndo(as('a', { no: 'M-0001', reason: WHY }));
  assert.ok(r.waiting && /^F-\d{4}$/.test(r.no));
  assert.strictEqual(o('M-0001').status, 'confirmed', 'nothing changes when it is asked');
  assert.match(logs('Asked a second admin')[0].details, /^F-\d{4} Undo confirmed other money: M-0001 · money out · 8 Dec 2026 · R7\.50 · Bank charges\. Why: Recorded twice/);
  await assert.rejects(adminOtherUndo(as('b', { no: 'M-0001', reason: 'Again' })), /already waiting/);
  await assert.rejects(adminFixDecide(as('a', { no: r.no, decision: 'confirmed' })), /You asked for this yourself/);
  await assert.rejects(adminFixDecide(as('look', { no: r.no, decision: 'confirmed' })), /Only full admins/);
  await assert.rejects(adminFixDecide(robot({ no: r.no, decision: 'confirmed' })), /Claude \(the robot\)/);
  const d = await adminFixDecide(as('b', { no: r.no, decision: 'confirmed' }));
  assert.deepStrictEqual(d.result, { no: 'M-0001', amount: 7.5, dir: 'out', entry: 'oth-M-0001-undo' });
  const m = o('M-0001');
  assert.deepStrictEqual([m.status, m.undoneBy, m.undoneByEmail, m.undoneApprovedByEmail, m.undoneReason, m.undoneFix, m.undoneAlone], ['undone', 'Admin a, approved by Admin b', 'a@test.local', 'b@test.local', WHY, r.no, undefined]);
  assert.ok(m.undoneAt instanceof Date, 'when');
  assert.ok(docs[`${S}/ledger/oth-M-0001`], 'the first entry stays');
  const u = docs[`${S}/ledger/oth-M-0001-undo`];
  assert.deepStrictEqual([u.dir, u.kind, u.amount, u.day, u.ref, u.reverses, u.undo], ['out', 'other', -7.5, '2026-12-08', 'M-0001', 'oth-M-0001', true]);
  const after = ledger.ledgerTotals(entries());
  assert.deepStrictEqual([after.out, after.otherOut, after.balance], [ledger.cents(before.out - 7.5), ledger.cents(before.otherOut - 7.5), ledger.cents(before.balance + 7.5)]);
  assert.deepStrictEqual(nightLedger(), [], 'the nightly ledger check still passes');
  assert.ok(ledger.ledgerCheck(entries(), [], [], { others: others() }).ok);
  // The log: the M number, the amount and the reason only.
  assert.deepStrictEqual(logs('Undid money out').map((l) => l.details), [`M-0001 R7.50: ${WHY}`]);
  // Done once: asking again or making it again is refused.
  await assert.rejects(adminOtherUndo(as('b', { no: 'M-0001', reason: 'Again please' })), /already undone/);
  // The ledger page: no Undo on it now, and the undo row is there.
  const L = await adminLedger(as('b', {}));
  assert.deepStrictEqual(L.entries.filter((e) => e.ref === 'M-0001').map((e) => [e.id, !!e.canUndo, !!e.undo]), [['oth-M-0001-undo', false, true], ['oth-M-0001', false, false]].sort((x, y) => (x[0] < y[0] ? 1 : -1)));
  assert.ok(L.check.ok);
});

test('the ledger check finds an undone record whose undo entry is missing or wrong, and an undo entry with no undone record', () => {
  const o1 = other('M-0001', { status: 'undone' }), e1 = entry(o1);
  const u = ledger.otherUndoEntry(o1, e1, { reason: 'x', by: 'A', at: t('2026-12-20') });
  assert.ok(ledger.ledgerCheck([e1, u], [], [], { others: [o1] }).ok);
  assert.deepStrictEqual(ledger.ledgerCheck([e1], [], [], { others: [o1] }).missing, ['oth-M-0001-undo']);
  assert.deepStrictEqual(ledger.ledgerCheck([e1, { ...u, amount: -5 }], [], [], { others: [o1] }).wrong, ['oth-M-0001-undo']);
  assert.deepStrictEqual(ledger.ledgerCheck([e1, u], [], [], { others: [{ ...o1, status: 'confirmed' }] }).extra, ['oth-M-0001-undo']);
  assert.deepStrictEqual(ledger.ledgerCheck([u], [], [], { others: [o1] }).missing, ['oth-M-0001']);
});

test('Bank and fixes: the entry and its undo are one bundle of R0, so no bank line is explained by money that is not there', () => {
  const o1 = other('M-0001', { status: 'undone' }), e1 = entry(o1), u = ledger.otherUndoEntry(o1, e1, { reason: 'x', by: 'A', at: t('2026-12-20') });
  const gap = (es) => bankGap({ statement: { from: '2026-12-01', to: '2026-12-31', opening: 1000, closing: 1000 }, entries: es, others: [o1] });
  const shown = (g) => g.groups.filter((x) => x.rows.length).map((x) => [x.id, x.rows.flatMap((r) => r.ids || [])]);
  assert.deepStrictEqual([gap([e1, u]).apart, shown(gap([e1, u]))], [0, []], 'undone: nothing to explain');
  assert.deepStrictEqual(shown(gap([e1])), [['outApp', ['oth-M-0001']]], 'without its undo it would be money out with no bank line');
});

test('a super admin alone: asks and approves it themselves while the setting is on, marked and logged; off, refused', async () => {
  world();
  const r = await adminOtherUndo(as('owner', { no: 'M-0005', reason: 'Confirmed by mistake' }));
  assert.match(r.note, /different full admin/);
  await assert.rejects(adminFixDecide(as('owner', { no: r.no, decision: 'confirmed' })), /You asked for this yourself/);
  on();
  await adminFixDecide(as('owner', { no: r.no, decision: 'confirmed' }));
  const m = o('M-0005');
  assert.deepStrictEqual([m.status, m.undoneAlone.byEmail], ['undone', 'owner@test.local']);
  assert.match(logs('Undid money in')[0].details, /^M-0005 R150: Confirmed by mistake · confirmed alone by a super admin$/);
  assert.strictEqual(docs[`${S}/ledger/oth-M-0005-undo`].amount, -150);
  assert.deepStrictEqual(nightLedger(), []);
  // A different full admin's ask approved by the super admin: not marked alone (two people anyway).
  const r2 = await adminOtherUndo(as('a', { no: 'M-0001', reason: 'Recorded twice' }));
  assert.match(r2.note, /different full admin/);
  await adminFixDecide(as('owner', { no: r2.no, decision: 'confirmed' }));
  assert.strictEqual(o('M-0001').undoneAlone, undefined);
});

test('refused: not confirmed, booked from a bank line, corrected in Bank and fixes, unknown, a bad reason, a limited admin, Claude', async () => {
  world();
  await assert.rejects(adminOtherUndo(as('a', { no: 'M-0002', reason: 'Recorded twice' })), /Only confirmed other money is undone\. M-0002 is still waiting for a second admin/);
  await assert.rejects(adminOtherUndo(as('a', { no: 'M-0003', reason: 'Recorded twice' })), /booked from a bank line by Claude's proposal Q-0007\. Put it back from that proposal/);
  await assert.rejects(adminOtherUndo(as('a', { no: 'M-0004', reason: 'Recorded twice' })), /corrected in Bank and fixes/);
  await assert.rejects(adminOtherUndo(as('a', { no: 'M-0099', reason: 'Recorded twice' })), /Entry not found/);
  await assert.rejects(adminOtherUndo(as('a', { no: 'P-0001', reason: 'Recorded twice' })), /Unknown entry/);
  await assert.rejects(adminOtherUndo(as('a', { no: 'M-0001', reason: 'no' })), /at least 3 letters/);
  await assert.rejects(adminOtherUndo(as('a', { no: 'M-0001', reason: 'ID 8001015009087' })), /Never a cellphone, ID or account number/);
  await assert.rejects(adminOtherUndo(as('look', { no: 'M-0001', reason: 'Recorded twice' })), /Only full admins/);
  await assert.rejects(adminOtherUndo(robot({ no: 'M-0001', reason: 'Recorded twice' })), /Claude \(the robot\)/);
  assert.strictEqual(logs('Asked a second admin').length, 0, 'nothing was asked');
  // The page offers Undo only where the server would take the ask.
  const L = await adminLedger(as('a', {}));
  assert.deepStrictEqual(L.entries.filter((e) => e.canUndo).map((e) => e.ref).sort(), ['M-0001', 'M-0005']);
});

test('checked again in the save: a record no longer confirmed, or corrected meanwhile, is not undone and the fix waits', async () => {
  world();
  const r = await adminOtherUndo(as('a', { no: 'M-0001', reason: 'Recorded twice' }));
  docs[`${S}/ledger/${ledger.otherFixEntryId('M-0001', 1)}`] = { id: 'oth-M-0001-fix1', kind: 'otherFix' };
  await assert.rejects(adminFixDecide(as('b', { no: r.no, decision: 'confirmed' })), /corrected in Bank and fixes/);
  assert.deepStrictEqual([o('M-0001').status, docs[`${S}/fixes/${r.no}`].status, docs[`${S}/ledger/oth-M-0001-undo`]], ['confirmed', 'to-check', undefined]);
  delete docs[`${S}/ledger/${ledger.otherFixEntryId('M-0001', 1)}`];
  o('M-0001').status = 'rejected';
  await assert.rejects(adminFixDecide(as('b', { no: r.no, decision: 'confirmed' })), /Only confirmed other money/);
  assert.strictEqual(docs[`${S}/ledger/oth-M-0001-undo`], undefined);
});

test('pure: every case that could leave a bank line or a booking pointing at nothing is refused', () => {
  const e = entry(other('M-0001'));
  assert.strictEqual(undoOtherBlock(other('M-0001'), e), '');
  assert.match(undoOtherBlock(other('M-0001', { line: 'L00000000000000aa' }), e), /booked from a bank line/);
  assert.match(undoOtherBlock(other('M-0001', { reverses: 'M-0000' }), e), /puts back M-0000/);
  assert.match(undoOtherBlock(other('M-0001', { reversedBy: 'M-0009' }), e), /already put back by M-0009/);
  assert.match(undoOtherBlock(other('M-0001', { bankLine: 'L00000000000000aa' }), e), /corrected in Bank and fixes/);
  assert.match(undoOtherBlock(other('M-0001'), null), /no entry in the money ledger/);
  assert.match(undoOtherBlock(other('M-0001'), { ...e, amount: 9 }), /does not match/);
  assert.match(undoOtherBlock(other('M-0001', { status: 'undone' }), e), /already undone/);
});

test('the page: Undo M-… only on a row the server marked, a reason box, then the ask; the robot cannot call it', () => {
  const s = src('web/admin/otherundo.js');
  assert.match(s, /e\.canUndo && full\(\)/);
  assert.match(s, /run\('adminOtherUndo', \{ no, reason: why \}/);
  assert.match(s, /reasons: 'undoOther'/);
  assert.match(src('web/admin/more.js'), /wireOtherUndo\(\$\('app'\), again\)/);
  assert.match(src('web/admin/sw.js'), /'otherundo\.js'/);
});

// 2.91.1, the review of #356: bank lines the money explains by amount and date are said on the ask and the approval row; a sum of
// several lines is refused; lines that changed between the ask and the approval are refused; the row says in or out, the day and why.
const addOut = (no, amount, day, lines) => {
  const x = other(no, { amount, day, reason: 'Printing for the meeting' });
  docs[`${S}/others/${no}`] = x; docs[`${S}/ledger/${ledger.otherEntryId(no)}`] = entry(x);
  for (const [key, d, out] of lines) docs[`${S}/bankOut/${key}`] = { key, d, out };
};
const fixOf = (no) => Object.entries(docs).find(([p, d]) => p === `${S}/fixes/${no}` && d)[1];

test('money out matched to one bank line by amount and date: the ask box and the approval row say so; approved, it is undone', async () => {
  world();
  addOut('M-0006', 400, '2026-12-03', [['OUT-0001', '2026-12-03', 400]]);
  const dry = await adminOtherUndo(as('a', { no: 'M-0006', dry: true }));
  assert.deepStrictEqual(dry, { ok: true, dry: true, bank: 'This explains bank line on 3 Dec 2026 R400. After the undo it shows as money out not in the app.' });
  assert.strictEqual(logs('Asked a second admin').length, 0, 'the check keeps nothing');
  const r = await adminOtherUndo(as('a', { no: 'M-0006', reason: 'Not ours: a bank error' }));
  assert.strictEqual(fixOf(r.no).summary, 'M-0006 · money out · 3 Dec 2026 · R400 · Printing for the meeting. This explains bank line on 3 Dec 2026 R400. After the undo it shows as money out not in the app.');
  assert.ok(!/Admin|@/.test(fixOf(r.no).summary), 'never who recorded or confirmed it');
  assert.deepStrictEqual(fixOf(r.no).data.lines, ['OUT-0001']);
  await adminFixDecide(as('b', { no: r.no, decision: 'confirmed' }));
  assert.strictEqual(o('M-0006').status, 'undone');
  assert.strictEqual((await adminOtherUndo(as('a', { no: 'M-0001', dry: true }))).bank, '', 'no bank line: nothing to say');
});

test('money out that is the sum of several bank lines: refused, on the check and on the ask', async () => {
  world();
  addOut('M-0007', 300, '2026-12-05', [['OUT-0002', '2026-12-05', 100], ['OUT-0003', '2026-12-05', 200]]);
  const why = /M-0007 is the money of 2 bank lines together \(5 Dec 2026 R100, 5 Dec 2026 R200\)\. It is not undone here/;
  await assert.rejects(adminOtherUndo(as('a', { no: 'M-0007', dry: true })), why);
  await assert.rejects(adminOtherUndo(as('a', { no: 'M-0007', reason: 'Recorded twice' })), why);
  assert.strictEqual(logs('Asked a second admin').length, 0);
  assert.strictEqual(o('M-0007').status, 'confirmed');
});

test('a bank line saved between the ask and the approval: refused, so the approver never approves lines they were not shown', async () => {
  world();
  const r = await adminOtherUndo(as('a', { no: 'M-0001', reason: WHY }));
  docs[`${S}/bankOut/OUT-0009`] = { key: 'OUT-0009', d: '2026-12-08', out: 7.5 };
  await assert.rejects(adminFixDecide(as('b', { no: r.no, decision: 'confirmed' })), /The bank lines M-0001 explains changed since this was asked/);
  assert.strictEqual(o('M-0001').status, 'confirmed');
  assert.strictEqual(docs[`${S}/ledger/${ledger.otherUndoEntryId('M-0001')}`], undefined);
});

test('the pure parts: the row says in or out, the day, the amount and what it was for; the bank lines; the ledger shows an undone money in as not green', () => {
  assert.strictEqual(undoSummary({ no: 'M-0005', dir: 'in', amount: 150, day: '2026-12-08', reason: 'A gift  to the fund' }, rand), 'M-0005 · money in · 8 Dec 2026 · R150 · A gift to the fund');
  assert.strictEqual(dayText('2026-01-31'), '31 Jan 2026');
  const lines = new Map([['K1', { key: 'K1', d: '2026-12-03', out: 400 }], ['K2', { key: 'K2', d: '2026-12-04', out: 400 }]]);
  const two = bankTie('M-0001', { single: new Map([['K2', { no: 'M-0001' }], ['K1', { no: 'M-0001' }], ['K3', { no: 'M-0002' }]]), groups: [] }, lines);
  assert.deepStrictEqual([two.keys, two.group], [['K1', 'K2'], false]);
  assert.strictEqual(bankNote(two, rand), 'This explains bank lines on 3 Dec 2026 R400, 4 Dec 2026 R400. After the undo they show as money out not in the app.');
  assert.strictEqual(bankBlock('M-0001', two, rand), '');
  const g = bankTie('M-0001', { single: new Map(), groups: [{ no: 'M-0001', keys: ['K2', 'K1'] }] }, lines);
  assert.ok(g.group && bankNote(g, rand) === '' && /^M-0001 is the money of 2 bank lines together/.test(bankBlock('M-0001', g, rand)));
  assert.match(src('web/admin/more.js'), /cls: sign\(e\)\.startsWith\('\+'\) \? 'ok' : ''/);
  assert.match(src('web/admin/more.js'), /acts: undoBtn\(e\) \? `<div class="row">\$\{undoBtn\(e\)\}<\/div>` : ''/);
  assert.match(src('web/admin/otherundo.js'), /run\('adminOtherUndo', \{ no, dry: true \}/);
});
