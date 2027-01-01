// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.58.0, Bank vs app R2: the fixes inside the groups. One line split across members (each share a payment waiting for a different
// admin; the shares add up to the line exactly; the line is then used), 2 to 4 lines as one payment, park and unpark an unknown payer
// (no member chosen, no money moved, admins-only words), money out not in the bank rejected or corrected by two full admins with a new
// ledger entry (the first stays; made once), and never undoing as a copy two payments that each have their own bank line. Refusals:
// sums that do not add up, an admin's own membership, the same admin approving, Claude (the robot). With the small in-memory store
// (memdb.mjs). Every name, number and amount is invented.
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import * as bf from '../../supabase/functions/api/lib/bankfix.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminDecidePayment, adminRecordFromStatement } from '../../supabase/functions/api/lib/adminpay.js';
import { adminBankGap } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminBankSplit, adminBankGroup, adminBankPark, adminBankUnpark, adminOtherCorrect } from '../../supabase/functions/api/lib/adminbankfix.js';
import { adminUndoPayment, adminDoubles } from '../../supabase/functions/api/lib/admindoubles.js';
import { othersAfterFixes, inLedger } from '../../supabase/functions/api/lib/moneyout.js';

const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const KEY = 'unit-test-robot-key-not-a-secret-0123456789';
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
async function asRobot(fn, data) {
  const r = await handle(new Request('http://localhost/functions/v1/api', { method: 'POST', headers: { 'content-type': 'application/json', 'x-robot-key': KEY }, body: JSON.stringify({ fn, data: { sid: SID, ...data } }) }));
  return { status: r.status, body: await r.json() };
}
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...more });
const member = (bp) => ({ bp, name: 'Made', surname: `Up${bp.slice(-1)}`, status: 'active', joinedAt: t('2026-10-01'), credit: 0, creditLog: [], calls: {}, regFee: { status: 'paid' } });

// An invented statement, 1 to 20 December, R1,000.00 to start.
let bal = 100000;
const mk = (d, inn, out, desc) => { bal += Math.round(inn * 100) - Math.round(out * 100); const l = { d, in: inn, out, fee: 0, bal: bal / 100, desc }; return { ...l, key: lineKey(l) }; };
const SPLIT = mk('2026-12-02', 225, 0, 'PAYMENT RECEIVED FOR THREE INVENTED');
const G1 = mk('2026-12-03', 40, 0, 'PAYMENT RECEIVED PART ONE');
const G2 = mk('2026-12-05', 35, 0, 'PAYMENT RECEIVED PART TWO');
const UNK = mk('2026-12-06', 50, 0, 'IMMEDIATE PAYMENT SOMEONE INVENTED');
const OUT = mk('2026-12-09', 0, 380, 'TRANSFER PRINTING INVENTED');
const LINES = [SPLIT, G1, G2, UNK, OUT];
const ST = '2026-12-01_2026-12-20';

let docs;
const pick = (pre) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${pre}/`) && p.split('/').length === 4).map(([, d]) => d);
const logs = () => JSON.stringify(pick('log'));
test.beforeEach(async () => {
  env.robotKeyHash = await robot.keyHash(KEY);
  env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async () => {} };
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one', { super: true, bp: 'BP-0009' }), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/three@test.local`]: adm('three'),
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/stats/statements`]: { list: [{ from: '2026-12-01', to: '2026-12-20', opening: 1000, closing: bal / 100 }] },
    [`${S}/bankStatements/${ST}`]: { id: ST, from: '2026-12-01', to: '2026-12-20', keys: LINES.map((l) => l.key), count: LINES.length },
    ...Object.fromEntries(LINES.map((l) => [`${S}/bankLines/${l.key}`, { ...l, st: ST }])),
    // Other money out: M-0003 was typed as R400 (the bank shows R380); M-0009 is R200 typed twice (no bank line at all).
    [`${S}/others/M-0003`]: { no: 'M-0003', dir: 'out', amount: 400, day: '2026-12-09', reason: 'Printing', bankRef: 'PRINT', status: 'confirmed' },
    [`${S}/others/M-0009`]: { no: 'M-0009', dir: 'out', amount: 200, day: '2026-12-10', reason: 'Airtime', bankRef: 'AIR', status: 'confirmed' },
    [`${S}/ledger/oth-M-0003`]: { id: 'oth-M-0003', dir: 'out', kind: 'other', amount: 400, cents: true, day: '2026-12-09', ref: 'M-0003' },
    [`${S}/ledger/oth-M-0009`]: { id: 'oth-M-0009', dir: 'out', kind: 'other', amount: 200, cents: true, day: '2026-12-10', ref: 'M-0009' },
  };
  for (const bp of ['BP-0001', 'BP-0002', 'BP-0003', 'BP-0009']) docs[`${S}/members/${bp}`] = member(bp);
  env.db = memDb(docs);
});
const gap = async (who = 'two') => (await adminBankGap(as(who, {}))).gap;
const grp = (g, id) => g.groups.find((x) => x.id === id);

/* ---------------- the pure rules ---------------- */

test('split and group: the amounts must add up to the bank line exactly; 2 to 8 members, 2 to 4 lines', () => {
  assert.deepStrictEqual(bf.cleanSplit(SPLIT, [{ bp: 'bp1', amount: 75 }, { bp: 'BP-0002', amount: '150.00' }]).parts.map((p) => [p.bp, p.amount]), [['BP-0001', 75], ['BP-0002', 150]]);
  assert.match(bf.cleanSplit(SPLIT, [{ bp: 'BP-0001', amount: 75 }, { bp: 'BP-0002', amount: 140 }]).error, /add up to R215\.00, but the bank line is R225\.00/);
  assert.match(bf.cleanSplit(SPLIT, [{ bp: 'BP-0001', amount: 225 }]).error, /2 to 8 members/);
  assert.match(bf.cleanSplit(SPLIT, [{ bp: 'BP-0001', amount: 75 }, { bp: 'bp-1', amount: 150 }]).error, /BP-0001 is there twice/);
  assert.match(bf.cleanSplit(SPLIT, [{ bp: 'BP-0001', amount: 75.001 }, { bp: 'BP-0002', amount: 150 }]).error, /amount for BP-0001/);
  assert.match(bf.cleanSplit(OUT, [{ bp: 'BP-0001', amount: 190 }, { bp: 'BP-0002', amount: 190 }]).error, /Only money that came in/);
  assert.deepStrictEqual([bf.cleanGroup([G2, G1]).total, bf.cleanGroup([G2, G1]).d], [7500, '2026-12-05']);
  assert.match(bf.cleanGroup([G1]).error, /2 to 4 bank lines/);
  assert.match(bf.cleanGroup([G1, G2], 80).error, /add up to R75\.00, but the payment is R80\.00/);
  assert.match(bf.cleanGroup([G1, G1]).error, /chosen twice/);
});

test('a line is busy while a live payment or a note holds it; free again when they were all rejected or undone', () => {
  const st = new Map([['P-0001', 'to-check'], ['P-0002', 'rejected'], ['P-0003', 'undone']]);
  assert.match(bf.lineBusy({ tie: { payNos: ['P-0001', 'P-0002'] }, status: st }), /already tied to P-0001/);
  assert.strictEqual(bf.lineBusy({ tie: { payNos: ['P-0002', 'P-0003'] }, status: st }), '');
  assert.match(bf.lineBusy({ tie: { payNos: [] } }), /already has a note/);
  assert.match(bf.lineBusy({ deposits: [{ status: 'assigned', payNo: 'P-0002', alsoPays: ['P-0001'] }], status: st }), /recorded as P-0001/);
  assert.match(bf.lineBusy({ deposits: [{ status: 'open' }] }), /waiting in the money check/);
  assert.match(bf.cleanPark({ note: 'x' }).error, /short note/);
  assert.deepStrictEqual(bf.cleanPark({ note: '  Same   name ', who: 'A cousin?' }).park, { note: 'Same name', who: 'A cousin?', asked: '' });
});

test('two payments with their own bank lines are two real payments; one line for both, or maybe the same line, never stops it', () => {
  const a = { no: 'P-0101' }, b = { no: 'P-0102' };
  const own = [{ key: SPLIT.key, d: '2026-12-02', amount: 75, payNos: ['P-0101'] }, { key: G1.key, d: '2026-12-02', amount: 75, payNos: ['P-0102'] }];
  assert.match(bf.twoLines(a, b, [], own), /^P-0101 and P-0102 each have their own bank line \(R75\.00 on 2026-12-02 and R75\.00 on 2026-12-02\)\. They are two real payments/);
  assert.strictEqual(bf.twoLines(a, b, [], [{ key: SPLIT.key, amount: 150, payNos: ['P-0101', 'P-0102'] }]), '', 'one line for both');
  assert.strictEqual(bf.twoLines(a, b, [], [own[0]]), '', 'only one has a line');
  // A deposit from before 2.56.0 (no key) on the same day and amount as a statement line may be the same line: not refused.
  assert.strictEqual(bf.twoLines(a, b, [{ status: 'assigned', payNo: 'P-0102', date: '2026-12-02', amount: 75 }], [{ key: SPLIT.key, d: '2026-12-02', amount: 75, payNos: ['P-0101'] }]), '');
  assert.match(bf.twoLines(a, b, [{ status: 'assigned', payNo: 'P-0102', date: '2026-12-03', amount: 75, lineKey: G1.key }], [own[0]]), /two real payments/);
});

test('a correction of money out: correct must be one bank line\'s amount exactly; reject (recorded twice) is gone (2.92.6)', () => {
  const o = { no: 'M-0003', dir: 'out', amount: 400, status: 'confirmed' };
  // 2.92.6 (the owner, 26 Dec 2026): Undo M-… on the money ledger is the one way to take other money back.
  assert.deepStrictEqual(bf.otherFixPlan(o, null, { how: 'reject' }), { error: bf.OTHER_REJECT_GONE });
  assert.match(bf.OTHER_REJECT_GONE, /Undo on its row in the money ledger/);
  assert.deepStrictEqual(bf.otherFixPlan(o, null, { how: 'correct', amount: 380, line: OUT }), { how: 'correct', was: 40000, now: 38000, change: -2000, n: 1, line: OUT.key });
  assert.match(bf.otherFixPlan(o, null, { how: 'correct', amount: 370, line: OUT }).error, /money out exactly: R380\.00/);
  assert.match(bf.otherFixPlan(o, null, { how: 'correct', amount: 400, line: OUT }).error, /already R400\.00/);
  assert.match(bf.otherFixPlan(o, { now: 0, n: 1 }, { how: 'reject' }).error, /already taken back out/);
  assert.match(bf.otherFixPlan({ ...o, dir: 'in' }, null, { how: 'reject' }).error, /Only money out/);
  assert.match(bf.otherFixPlan({ ...o, status: 'to-check' }, null, { how: 'reject' }).error, /confirmed/);
});

/* ---------------- split: one line, several members ---------------- */

test('split: one payment per member for their share, waiting for a different admin; the line is then fully used', async () => {
  const r = await adminBankSplit(as('two', { key: SPLIT.key, parts: [{ bp: 'BP-0001', amount: 75 }, { bp: 'BP-0002', amount: 150 }] }));
  assert.deepStrictEqual(r.payNos, ['P-0001', 'P-0002']);
  const ps = r.payNos.map((n) => docs[`${S}/payments/${n}`]);
  assert.deepStrictEqual(ps.map((p) => [p.bp, p.amount, p.status, p.paidOn, p.recordedBy]), [['BP-0001', 75, 'to-check', '2026-12-02', 'two@test.local'], ['BP-0002', 150, 'to-check', '2026-12-02', 'two@test.local']]);
  assert.ok(ps.every((p) => !/INVENTED|THREE/.test(JSON.stringify(p))), 'the bank line\'s words are not on a payment a member can read');
  const tie = docs[`${S}/statementLines/${SPLIT.key}`];
  assert.deepStrictEqual([tie.payNos, tie.shares, tie.how], [['P-0001', 'P-0002'], { 'P-0001': 75, 'P-0002': 150 }, 'split']);
  assert.strictEqual(pick('ledger').length, 2, 'no money moved: nothing in the ledger until a payment is confirmed');
  // The line is used: not split, recorded or parked again.
  await assert.rejects(adminBankSplit(as('three', { key: SPLIT.key, parts: [{ bp: 'BP-0001', amount: 75 }, { bp: 'BP-0003', amount: 150 }] })), /already tied to P-0001 and P-0002/);
  await assert.rejects(adminRecordFromStatement(as('three', { bp: 'BP-0003', amount: 225, date: SPLIT.d, line: SPLIT.desc, amounts: [225, SPLIT.bal], key: SPLIT.key })), /already tied to P-0001 and P-0002/);
  await assert.rejects(adminBankPark(as('three', { key: SPLIT.key, note: 'Who is this' })), /already tied/);
  // In Bank vs app it is waiting for a check, by its two payments.
  const w = grp(await gap(), 'waiting');
  assert.deepStrictEqual(w.rows.find((x) => x.keys.includes(SPLIT.key)).refs, ['P-0001', 'P-0002']);
  // The second step: a different admin confirms each; the admin who recorded it cannot.
  await assert.rejects(adminDecidePayment(as('two', { no: 'P-0001', decision: 'confirmed' })), /different admin|recorded/i);
  await adminDecidePayment(as('three', { no: 'P-0001', decision: 'confirmed' }));
  await adminDecidePayment(as('three', { no: 'P-0002', decision: 'confirmed' }));
  const g = await gap();
  assert.ok(!g.groups.some((x) => x.rows.some((row) => row.keys.includes(SPLIT.key) && x.fix)), 'the line is explained: bank R225.00, app R75.00 + R150.00');
  assert.strictEqual(g.sum, g.apart);
  assert.match(logs(), /Split a bank line across members","details":"Line L[0-9a-f]{6} \(R225\.00\): P-0001 BP-0001 R75\.00, P-0002 BP-0002 R150\.00/);
  assert.doesNotMatch(logs(), /INVENTED/, 'numbers only in the log');
});

test('split refusals: the sums, an admin\'s own membership, the robot, a member that does not exist; nothing is saved', async () => {
  await assert.rejects(adminBankSplit(as('two', { key: SPLIT.key, parts: [{ bp: 'BP-0001', amount: 75 }, { bp: 'BP-0002', amount: 100 }] })), /add up to R175\.00, but the bank line is R225\.00/);
  await assert.rejects(adminBankSplit(as('one', { key: SPLIT.key, parts: [{ bp: 'BP-0001', amount: 75 }, { bp: 'bp9', amount: 150 }] })), /BP-0009 is your own membership, so you cannot record a payment from this bank line/);
  await assert.rejects(adminBankSplit(as('two', { key: SPLIT.key, parts: [{ bp: 'BP-0001', amount: 75 }, { bp: 'BP-0404', amount: 150 }] })), /Member not found/);
  await assert.rejects(adminBankSplit(as('two', { key: 'Lnotakey', parts: [] })), /Unknown bank line/);
  assert.strictEqual((await asRobot('adminBankSplit', { key: SPLIT.key, parts: [{ bp: 'BP-0001', amount: 75 }, { bp: 'BP-0002', amount: 150 }] })).status, 403);
  assert.strictEqual(pick('payments').length, 0);
  assert.strictEqual(docs[`${S}/statementLines/${SPLIT.key}`], undefined);
});

/* ---------------- group: several lines, one payment ---------------- */

test('group: 2 lines are one payment waiting for a check, tied to both; or tied to a confirmed payment by two full admins', async () => {
  await assert.rejects(adminBankGroup(as('one', { keys: [G1.key, G2.key], bp: 'BP-0009' })), /your own membership/);
  const r = await adminBankGroup(as('two', { keys: [G2.key, G1.key], bp: 'bp3' }));
  assert.deepStrictEqual([r.payNo, r.bp, r.amount], ['P-0001', 'BP-0003', 75]);
  assert.deepStrictEqual([docs[`${S}/payments/P-0001`].paidOn, docs[`${S}/payments/P-0001`].status], ['2026-12-05', 'to-check']);
  for (const l of [G1, G2]) assert.deepStrictEqual([docs[`${S}/statementLines/${l.key}`].payNos, docs[`${S}/statementLines/${l.key}`].how], [['P-0001'], 'group']);
  await assert.rejects(adminBankGroup(as('two', { keys: [G1.key, G2.key], bp: 'BP-0002' })), /already tied to P-0001/);
  await adminDecidePayment(as('three', { no: 'P-0001', decision: 'confirmed' }));
  const g = await gap();
  assert.ok(!g.groups.some((x) => x.fix && x.rows.some((row) => row.keys.includes(G1.key) || row.keys.includes(G2.key))), 'both lines and the payment: R0 apart');

  // A payment already confirmed (P-0005, R75): the lines are tied to it only when a different full admin approves (tieLines).
  delete docs[`${S}/statementLines/${G1.key}`]; delete docs[`${S}/statementLines/${G2.key}`];
  docs[`${S}/payments/P-0005`] = { no: 'P-0005', bp: 'BP-0002', amount: 80, paidOn: '2026-12-05', status: 'confirmed' };
  await assert.rejects(adminBankGroup(as('two', { keys: [G1.key, G2.key], payNo: 'P-0005' })), /add up to R75\.00, but the payment is R80\.00/);
  docs[`${S}/payments/P-0005`].amount = 75;
  const asked = await adminBankGroup(as('two', { keys: [G1.key, G2.key], payNo: 'P-0005' }));
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no));
  assert.strictEqual(docs[`${S}/statementLines/${G1.key}`], undefined, 'nothing tied yet');
  await assert.rejects(adminFixDecide(as('two', { no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  await adminFixDecide(as('three', { no: asked.no, decision: 'confirmed' }));
  assert.deepStrictEqual(docs[`${S}/statementLines/${G2.key}`].payNos, ['P-0005']);
});

/* ---------------- park ---------------- */

test('park: the line moves to Explained (parked) with its note for admins; no member, no money; unpark puts it back', async () => {
  const before = await gap();
  assert.ok(grp(before, 'unknown').rows.some((x) => x.keys.includes(UNK.key)));
  await assert.rejects(adminBankPark(as('two', { key: UNK.key, note: 'x' })), /short note/);
  await assert.rejects(adminBankPark(as('two', { key: OUT.key, note: 'Who is this' })), /Only money that came in/);
  assert.strictEqual((await asRobot('adminBankPark', { key: UNK.key, note: 'Claude guesses' })).status, 403);
  await adminBankPark(as('two', { key: UNK.key, note: 'Looks like a cousin of a member', who: 'Invented Cousin', asked: 'Admins WhatsApp' }));
  await assert.rejects(adminBankPark(as('three', { key: UNK.key, note: 'Again' })), /already parked/);
  const g = await gap();
  const row = grp(g, 'parked').rows[0];
  assert.deepStrictEqual([grp(g, 'parked').fix, row.keys, row.park.note, row.park.who], [false, [UNK.key], 'Looks like a cousin of a member', 'Invented Cousin']);
  assert.ok(!grp(g, 'unknown') || !grp(g, 'unknown').rows.some((x) => x.keys.includes(UNK.key)));
  assert.strictEqual(g.sum, g.apart, 'still exact');
  assert.strictEqual(pick('payments').length, 0); assert.strictEqual(pick('ledger').length, 2);
  // Claude reads numbers only: not the line's words, not the note.
  const rg = (await asRobot('adminBankGap', {})).body.result || (await asRobot('adminBankGap', {})).body;
  assert.doesNotMatch(JSON.stringify(rg), /cousin|Cousin|WhatsApp|SOMEONE/);
  assert.doesNotMatch(logs(), /cousin|Cousin|WhatsApp/, 'the note is never in the log');
  await adminBankUnpark(as('three', { key: UNK.key }));
  assert.ok(grp(await gap(), 'unknown').rows.some((x) => x.keys.includes(UNK.key)));
  assert.strictEqual(docs[`${S}/bankLines/${UNK.key}`].parkedBefore[0].note, 'Looks like a cousin of a member');
});

/* ---------------- money out: reject and correct, two full admins ---------------- */

test('money out recorded twice: Reject is refused since 2.92.6 (Undo M-… on the ledger is the one way); nothing is asked or changed', async () => {
  const g0 = await gap();
  assert.deepStrictEqual(grp(g0, 'outApp').rows.flatMap((x) => x.refs).sort(), ['M-0003', 'M-0009']);
  assert.strictEqual((await asRobot('adminOtherCorrect', { no: 'M-0009', how: 'reject', st: ST, reason: 'Recorded twice' })).status, 403);
  await assert.rejects(adminOtherCorrect(as('two', { no: 'M-0009', how: 'reject', st: ST })), /Say why/);
  const before = Object.keys(docs).filter((k) => k.startsWith(`${S}/fixes/`) || k.startsWith(`${S}/ledger/`)).length;
  await assert.rejects(adminOtherCorrect(as('two', { no: 'M-0009', how: 'reject', st: ST, reason: 'Recorded twice' })), /Reject \(recorded twice\) is no longer here/);
  assert.strictEqual(Object.keys(docs).filter((k) => k.startsWith(`${S}/fixes/`) || k.startsWith(`${S}/ledger/`)).length, before, 'nothing asked, nothing in the ledger');
  assert.strictEqual(docs[`${S}/ledger/oth-M-0009-fix1`], undefined);
  assert.ok(grp(await gap(), 'outApp').rows.some((x) => x.refs.includes('M-0009')), 'it stays for Undo on the ledger');
});

test('a Reject (recorded twice) asked before 2.92.6 and still waiting is refused when a second admin approves it; nothing is made; Not accepted still works', async () => {
  // Asked by Admin two before 2.92.6, when Reject was still on the page (the record as askFix kept it then).
  const F = 'F-0091', fx = `${S}/fixes/${F}`;
  docs[fx] = { no: F, kind: 'otherCorrect', label: 'Correct money out that is not in the bank', data: { no: 'M-0009', how: 'reject', amount: 0, key: '', st: ST, n: 1, reason: 'Recorded twice' },
    key: 'otherCorrect:M-0009', summary: 'M-0009 R200.00 recorded twice: a new entry of −R200.00', reason: 'Recorded twice', status: 'to-check',
    askedBy: 'Admin two', askedByEmail: 'two@test.local', askedSuper: false, at: new Date() };
  const before = JSON.stringify([docs[`${S}/others/M-0009`], pick('ledger')]);
  // The approve step checks it again (outFacts, then bankfix.otherFixPlan): refused with the same words as the page.
  await assert.rejects(adminFixDecide(as('one', { no: F, decision: 'confirmed' })), /Reject \(recorded twice\) is no longer here\. To take this money back, use Undo on its row in the money ledger/);
  assert.strictEqual(JSON.stringify([docs[`${S}/others/M-0009`], pick('ledger')]), before, 'no new entry, M-0009 unchanged');
  assert.strictEqual(docs[`${S}/ledger/oth-M-0009-fix1`], undefined);
  assert.strictEqual(docs[`${S}/fixRuns/${F}`], undefined, 'never made');
  assert.deepStrictEqual([docs[fx].status, /no longer here/.test(docs[fx].lastTry.error)], ['to-check', true], 'it waits again, with why, so it can be turned down');
  assert.ok(grp(await gap(), 'outApp').rows.some((x) => x.refs.includes('M-0009')), 'it stays for Undo on the ledger');
  // Turning it down works as for any fix.
  await adminFixDecide(as('one', { no: F, decision: 'rejected', note: 'Use Undo on the ledger' }));
  assert.strictEqual(docs[fx].status, 'rejected');
});

test('money out with the wrong amount: corrected to the bank line, and the line and the entry agree to the cent', async () => {
  await assert.rejects(adminOtherCorrect(as('two', { no: 'M-0003', how: 'correct', amount: 370, key: OUT.key, st: ST, reason: 'The bank shows R380' })), /money out exactly: R380\.00/);
  await assert.rejects(adminOtherCorrect(as('two', { no: 'M-0003', how: 'correct', amount: 225, key: SPLIT.key, st: ST, reason: 'Wrong line' })), /money-out bank line/);
  const a = await adminOtherCorrect(as('two', { no: 'M-0003', how: 'correct', amount: 380, key: OUT.key, st: ST, reason: 'The bank shows R380' }));
  assert.match(docs[`${S}/fixes/${a.no}`].summary, /^M-0003 R400\.00 corrected to R380\.00, as the bank line of 2026-12-09 shows: a new entry of −R20\.00/);
  await adminFixDecide(as('one', { no: a.no, decision: 'confirmed' }));
  assert.deepStrictEqual([docs[`${S}/ledger/oth-M-0003-fix1`].amount, docs[`${S}/ledger/oth-M-0003-fix1`].line, docs[`${S}/others/M-0003`].amountNow], [-20, OUT.key, 380]);
  const g = await gap();
  assert.ok(!grp(g, 'outBank'), 'the R380 line is in the ledger now');
  assert.ok(!grp(g, 'outApp').rows.some((x) => x.refs.includes('M-0003')));
  assert.strictEqual(g.sum, g.apart);
  // Money out sees it the same way (moneyout.js): the line is M-0003's, at R380.
  const now = othersAfterFixes(pick('others'), ledger.otherFixes(pick('ledger')));
  assert.strictEqual(inLedger([{ ...OUT }], { others: now }).single.get(OUT.key).no, 'M-0003');
  // A made-up entry that would take money out below R0 is wrong in the ledger check.
  const bad = pick('ledger').concat([{ id: 'oth-M-0003-fix2', dir: 'out', kind: 'otherFix', amount: -500, now: -120, ref: 'M-0003', fixes: 'oth-M-0003', n: 2 }]);
  assert.deepStrictEqual(ledger.ledgerCheck(bad, [], [], { others: pick('others') }).wrong, ['oth-M-0003-fix2']);
});

/* ---------------- never undone as a copy with two bank lines ---------------- */

test('undo as a copy is refused when each payment has its own bank line; the doubles page says why', async () => {
  const p = (no) => ({ no, bp: 'BP-0001', member: 'Made Up1', amount: 75, items: ['ADV1'], paidOn: '2026-12-03', status: 'confirmed', receivedAt: t('2026-12-03T09:00:00Z'),
    applied: { paid: [], credit: 75, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } } });
  docs[`${S}/members/BP-0001`].credit = 150;
  for (const no of ['P-0101', 'P-0102']) { docs[`${S}/payments/${no}`] = p(no); docs[`${S}/ledger/pay-${no}`] = { id: `pay-${no}`, dir: 'in', kind: 'payment', amount: 75, cents: true, ref: no, day: '2026-12-03' }; }
  docs[`${S}/statementLines/${G1.key}`] = { key: G1.key, d: '2026-12-03', amount: 75, payNos: ['P-0101'] };
  docs[`${S}/statementLines/${G2.key}`] = { key: G2.key, d: '2026-12-03', amount: 75, payNos: ['P-0102'] };
  const d = await adminDoubles(as('two', {}));
  const pair = d.open.find((x) => x.key === 'P-0101+P-0102');
  assert.match(pair.twoLines, /each have their own bank line/);
  await assert.rejects(adminUndoPayment(as('two', { no: 'P-0102', pair: 'P-0101', reason: 'Same money as P-0101' })), /P-0102 and P-0101 each have their own bank line .* They are two real payments, not the same money/);
  // Not as a copy (another reason, no pair): still asked as usual.
  const r = await adminUndoPayment(as('two', { no: 'P-0102', reason: 'The bank took the money back' }));
  assert.ok(r.waiting);
});

/* ---------------- the page (web/admin/bankfix.js and doubles.js), with no page ---------------- */

test('the page: ticks and one button in the groups to record from; each fix button in its own group; amounts with rand()', async () => {
  const w = await import('../../web/admin/bankfix.js');
  const row = (more = {}) => ({ keys: ['Labc123'], d: '2026-12-06', amount: 5000, desc: 'INVENTED', line: { in: 50 }, refs: [], ...more });
  assert.match(w.tickHtml('unknown', row(), 3), /<label class="bgtick"><input type="checkbox" data-bgtick="unknown:3">/);
  assert.strictEqual(w.tickHtml('unknown', row({ keys: ['a', 'b'] }), 3), '', 'a bundle of lines is not ticked');
  assert.strictEqual(w.tickHtml('outBank', row(), 0), '');
  assert.match(w.tickButton('unrecorded'), /data-bgticked="unrecorded">Record the ticked lines/);
  assert.strictEqual(w.tickButton('parked'), '');
  const b = (gid, x, me) => w.rowFixButtons(gid, x, 0, me).join('');
  assert.match(b('unknown', row()), /data-bgpark="unknown:0">Park it/);
  assert.match(b('parked', row()), /data-bgunpark="Labc123">Unpark/);
  // 2.93.0, the review of #366: an undone copy (undoneCopy) a super admin restores; any other undone payment a full admin re-opens.
  assert.match(b('undone', row({ undone: 'P-0101', undoneCopy: true }), { super: true }), /data-bgrestore="P-0101" data-copy="1" aria-label="Bring P-0101 back">Bring it back</);
  assert.strictEqual(b('undone', row({ undone: 'P-0101', undoneCopy: true }), { super: false }), '', 'a super admin restores');
  assert.match(w.rowNote('undone', row({ undone: 'P-0101', undoneCopy: true }), {}), /A super admin restores it here/);
  assert.match(b('undone', row({ undone: 'P-0101' }), { super: false }), /data-bgrestore="P-0101" data-copy="" aria-label="Bring P-0101 back">Bring it back</, 'a full admin re-opens');
  assert.strictEqual(w.rowNote('undone', row({ undone: 'P-0101' }), {}), '');
  assert.match(b('outApp', row({ refs: ['M-0003'], amount: -40000 })), /data-bgcorrect="outApp:0">Correct<\/button>.*data-go="ledger">Undo it in the ledger</);
  assert.strictEqual(b('outApp', row({ refs: ['C-0001'] })), '', 'a payout is fixed on its own page');
  assert.match(b('dateFar', row({ refs: ['P-0101'], paidOn: '2026-11-01', bankDay: '2026-12-06' }), { super: true }), /data-bgdate="dateFar:0" aria-label="Set the paid date to 6 Dec 2026">Use bank date</);
  assert.strictEqual(b('dateFar', row({ refs: ['P-0101', 'P-0102'], bankDay: '2026-12-06' }), { super: true }), '', 'one payment at a time');
  assert.match(w.rowNote('parked', row({ park: { note: 'A cousin <b>?</b>', who: 'Invented', asked: '', by: 'Admin two' } })), /^A cousin <b>\?<\/b> · Might be: Invented · Parked by Admin two$/, 'escaped where it is shown');
  assert.deepStrictEqual(w.splitSum(22500, [{ bp: 'BP-0001', amount: 'R75' }, { bp: 'BP-0002', amount: '60' }]).error, 'R90.00 still to share.');
  assert.ok(w.splitSum(22550, [{ bp: 'BP-0001', amount: '75,50' }, { bp: 'BP-0002', amount: 'R150' }]).ok, 'a comma for cents');
  assert.ok(w.splitSum(150000, [{ bp: 'BP-0001', amount: '1,425' }, { bp: 'BP-0002', amount: '75' }]).ok, 'a comma for thousands');
  assert.strictEqual(w.splitSum(22500, [{ bp: 'BP-0001', amount: '75' }, { bp: 'BP-0002', amount: '160' }]).error, 'R10.00 too much.');
  assert.strictEqual(w.splitSum(22500, [{ bp: 'BP-0001', amount: '225' }]).error, 'Add at least 2 members.');
  assert.ok(w.splitSum(22550, [{ bp: 'BP-0001', amount: '75.50' }, { bp: 'BP-0002', amount: '150' }]).ok);
  assert.deepStrictEqual(w.outLines({ groups: [{ id: 'outBank', rows: [row({ amount: -38000, keys: ['Lout'] }), row({ amount: -500, fee: true, keys: ['Lfee'] })] }] }).map((l) => [l.key, l.c]), [['Lout', 38000]]);
  assert.strictEqual(w.keysWords({ add: 1, have: 3, left: 0 }), '1 deposit gets its key. 3 already have it. 0 are not on a saved statement yet.');
  // Amounts to the cent, as the statement and the rest of the page (rand() underneath).
  assert.deepStrictEqual([w.rr(134430), w.rr(7500), w.rr(-2000), w.rr(150000000)], ['R1,344.30', 'R75.00', '−R20.00', 'R1,500,000.00']);
  const page = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
  assert.match(page('bankgap.js'), /rowFixButtons\(gid, x, i, \{ super: superAdmin\(\) \}\)/);
  assert.match(page('bankgap.js'), /\$\{esc\(note\)\}/, 'the parked note is escaped');
  assert.match(page('sw.js'), /'bankfix\.js', 'bankacts\.js'/);
  for (const call of ['adminBankSplit', 'adminBankGroup', 'adminBankPark', 'adminBankUnpark', 'adminOtherCorrect', 'adminFixPaidDate', 'adminBankKeys']) assert.match(page('bankacts.js'), new RegExp(`'${call}'`), call);
  // 2.93.0: one Bring it back (bringback.js): Restore, or Re-open for a payment not undone as a copy.
  for (const call of ['adminRestorePayment', 'adminReopenPayment']) assert.match(page('bringback.js'), new RegExp(`'${call}'`), call);
  assert.match(page('bankacts.js'), /on\('data-bgrestore', \(b\) => bringBack\(\{ no: b\.dataset\.bgrestore, status: 'undone', undonePair: b\.dataset\.copy \? 'a copy' : '' \}, again\)\)/);
});

test('the doubles page: a pair with two bank lines shows why, with no Undo, and Both are real first', async () => {
  const { dblCard } = await import('../../web/admin/doubles.js');
  const side = (no) => ({ no, bp: 'BP-0103', amount: 75, paidOn: '2026-11-29', items: ['L-0007'], by: 'the member', status: 'confirmed', at: Date.parse('2026-11-29T09:10Z') });
  const x = { key: 'P-0431+P-0433', bp: 'BP-0103', member: 'Made Up', a: side('P-0431'), b: side('P-0433'), kinds: ['double'], stops: [] };
  assert.match(dblCard(x, 0), /data-dundo="P-\d+:P-\d+"/, 'without two lines: Undo as before');
  const html = dblCard({ ...x, twoLines: 'P-0431 and P-0433 each have their own bank line (R75.00 on 2026-11-29 and R75.00 on 2026-11-29). They are two real payments, not the same money.' }, 0);
  assert.doesNotMatch(html, /data-dundo/);
  assert.match(html, /Not undone as a copy\./); // why (each its own bank line) is said once, in the box above the two (2.97.0)
  assert.match(html, /each have their own bank line/);
});
