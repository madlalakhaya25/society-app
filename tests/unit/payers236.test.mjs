// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.36.0 (the owner, 19 Dec 2026: the payer list was far too long): a payer's name is only a person's name (never a reference, a bank
// or "Payment"), one person written two ways is one payer, and the admins are asked only about a payer of two or more BP numbers (one
// item for all of them) or a name that is not the member's. A payer of their own BP number is linked without a question, only from a
// confirmed payment. The money check: a BP number in the reference wins over a payer's name. All names and numbers are made up.
import test from 'node:test';
import assert from 'node:assert';
import * as P from '../../supabase/functions/api/lib/payers.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { adminPayers, adminPayerDecide, adminPayerTidy, payerLearn, learnPayer, payerUnlearn, OWN_NAME } from '../../supabase/functions/api/lib/adminpayers.js';
import { adminTodoMore } from '../../supabase/functions/api/lib/adminweek.js';
import { parseStatement, reconcile, bpIn } from '../../web/admin/reconcile.js';
import { payerItemCard, tidyCard, payerWaiting } from '../../web/admin/flags.js';
import { todoRows } from '../../web/admin/adminnav.js';
import { memDb } from './memdb.mjs';

/* ---------- the cleaner ---------- */

test('a reference, a bank, a channel or a generic word is never a payer name', () => {
  for (const junk of ['BP0907', 'Ref BP0907', 'REF PAYMENT', 'Payment Received: Bp-0126', 'P-0958', 'L-0001 contribution', 'Transfer', 'Deposit 12345678',
    'Capitec', 'FNB App Payment', 'ABSA BANK', 'Standard Bank', 'Nedbank', 'TymeBank', 'African Bank', 'Discovery Bank', 'Bank Zero',
    'Shoprite Money Transfer', 'Checkers Money Send', 'Pick n Pay money transfer', 'ATM Cash Deposit', 'Cash deposit Testville', 'Immediate Payment',
    'PayShap Payment Received: 294', 'Busizwe Phuthuma', 'Busizwe Phuthuma Burial Society', 'Funeral contribution', '****1234', 'xxxx5678', 'acc 0456',
    'Mr', 'Mama Madeup', 'Madeup', 'T', 'Bp Number 0104', 'PP0907', 'BPMADEUP']) {
    assert.strictEqual(P.cleanName(junk), '', junk);
  }
  assert.strictEqual(P.canRecognise(P.lineFacts('Capitec BP0907')), false, 'a bank and a reference: not a payer (it was before 2.36.0)');
  assert.strictEqual(P.canRecognise(P.lineFacts('Busizwe Phuthuma')), false, 'the society\'s own name as the reference');
  assert.strictEqual(P.canRecognise(P.lineFacts('ATM Cash Deposit Testville')), false, 'a cash deposit with no reference');
  assert.strictEqual(P.payerCheck(P.lineFacts('Immediate Payment Capitec'), [], 'BP-0001').newPayer, null, 'no new payer');
  assert.ok(P.canRecognise({ bank: 'FNB', last4: '1234', name: '' }), 'the bank with the account digits is still a payer');
});

test('what is left of a name: capitals, no titles, dots or references, in the order written', () => {
  const cases = [['MR T. MOKOENA', 'T MOKOENA'], ['Payment Received: BP0907 T Madeup', 'T MADEUP'], ['PayShap Bp0007Madeup T', 'MADEUP T'],
    ['Mrs Thandi  Madeup-Pretend', 'THANDI MADEUP PRETEND'], ['ABSA ****0123 N Pretend', 'N PRETEND'], ['Bp Number 0104 Zola Inventa', 'ZOLA INVENTA'],
    ['P-0958 NP DLAMINI-TEST', 'NP DLAMINI TEST'], ["O'Neil Sample", 'ONEIL SAMPLE']];
  for (const [line, want] of cases) assert.strictEqual(P.cleanName(line), want, line);
  assert.strictEqual(P.lineFacts('ABSA BANK Bp0907 N Pretend').name, 'N PRETEND');
  assert.deepStrictEqual(P.refBps('BP Number 0104 T Madeup'), ['BP-0104'], '"BP Number" is read as a BP number');
});

/* ---------- the same person ---------- */

test('one person written several ways is one payer; different initials, different first names and a surname alone are not', () => {
  const same = ['T Mokoena', 'T. Mokoena', 'MR T MOKOENA', 'MOKOENA T', 'Thandi Mokoena', 'Mokoena Thandi', 'Mokoena, T.'];
  for (const a of same) for (const b of same) assert.ok(P.samePerson(a, b), `${a} = ${b}`);
  assert.ok(P.samePerson('TN Mokoena', 'Thandi Nomsa Mokoena'), 'initials run together');
  for (const [a, b] of [['T Mokoena', 'N Mokoena'], ['Thabo Mokoena', 'Thandi Mokoena'], ['Mokoena', 'T Mokoena'], ['Mokoena', 'Mokoena'],
    ['T Mokoena', 'T Madeup'], ['BP0907', 'BP0907'], ['Capitec', 'Capitec']]) assert.strictEqual(P.samePerson(a, b), false, `${a} is not ${b}`);
});

test('is the payer the member? the surname and a first name (a short form counts) or its first letter', () => {
  const m = { name: 'Thandiwe Nomsa', surname: 'Mokoena' };
  for (const n of ['T Mokoena', 'Mokoena T', 'Thandiwe Mokoena', 'Thandi Mokoena', 'N Mokoena', 'TN MOKOENA', 'Nomsa Mokoena']) assert.ok(P.nameIsMember(n, m), n);
  for (const n of ['Thabo Mokoena', 'S Mokoena', 'Mokoena', 'T Madeup', '', 'BP0907']) assert.strictEqual(P.nameIsMember(n, m), false, n);
  assert.ok(P.nameIsMember('J van der Testhuis', { name: 'Jana', surname: 'van der Testhuis' }), 'van, der stay part of the surname');
  assert.strictEqual(P.nameIsMember('J van', { name: 'Jana', surname: 'van der Testhuis' }), false, 'a particle alone is not the surname');
});

/* ---------- what the admins are asked ---------- */

const sug = (key, bp, name, extra = {}) => ({ key, bp, status: 'suggested', payer: { bank: '', last4: '', name, ref: '' }, payerId: '', from: [{ kind: 'statement', pay: `P-${key.slice(-4)}`, day: '2026-12-16', amount: 75 }], refSays: [], ...extra });
const MEMBERS = {
  'BP-0001': { name: 'Thandi', surname: 'Mokoena' }, 'BP-0002': { name: 'Sipho', surname: 'Mokoena' }, 'BP-0003': { name: 'Lerato', surname: 'Madeup' },
  'BP-0004': { name: 'Zola', surname: 'Inventa' }, 'BP-0005': { name: 'Ayanda', surname: 'Pretend' }, 'BP-0006': { name: 'Bongi', surname: 'Sample' },
  'BP-0007': { name: 'Thabo', surname: 'Testa' }, 'BP-0008': { name: 'Thandeka', surname: 'Testa' },
};

test('the list: junk left out, own-name payers quiet, one item per payer of several BP numbers (most first), then a name that is not the member\'s', () => {
  const suggestions = [
    // One person written three ways, paying for three members: ONE item with three BP numbers.
    sug('pl0000000000000001', 'BP-0001', 'T MOKOENA'), sug('pl0000000000000002', 'BP-0002', 'MOKOENA THANDI'), sug('pl0000000000000003', 'BP-0003', 'T. MOKOENA'),
    // Someone else paying for two members.
    sug('pl0000000000000004', 'BP-0004', 'N PRETEND'), sug('pl0000000000000005', 'BP-0005', 'PRETEND N'),
    // Pays only for their own BP number: no question.
    sug('pl0000000000000006', 'BP-0006', 'B SAMPLE'), sug('pl0000000000000016', 'BP-0006', 'BONGI SAMPLE'),
    // Pays for one member whose name is not theirs: one item.
    sug('pl0000000000000007', 'BP-0004', 'K MADEUP'),
    // Junk from before 2.36.0: a reference, a bank, one word.
    sug('pl0000000000000008', 'BP-0004', ''), { ...sug('pl0000000000000009', 'BP-0005', 'BP0907'), payer: { bank: 'Capitec', last4: '', name: '', ref: 'BP0907' } },
    sug('pl0000000000000010', 'BP-0006', 'SAMPLE'), sug('pl0000000000000011', 'BP-0004', 'BUSIZWE PHUTHUMA'),
  ];
  const r = P.payerReview({ suggestions, payers: [], members: MEMBERS });
  assert.deepStrictEqual(r.junk.sort(), ['pl0000000000000008', 'pl0000000000000009', 'pl0000000000000010', 'pl0000000000000011']);
  assert.deepStrictEqual(r.quiet, [{ keys: ['pl0000000000000006', 'pl0000000000000016'], bp: 'BP-0006', payerId: '' }]);
  assert.deepStrictEqual(r.items.map((it) => [it.kind, it.label, it.bps.map((b) => b.bp)]), [
    ['many', 'MOKOENA THANDI', ['BP-0001', 'BP-0002', 'BP-0003']],
    ['many', 'N PRETEND', ['BP-0004', 'BP-0005']],
    ['other', 'K MADEUP', ['BP-0004']],
  ]);
  assert.deepStrictEqual(r.items[0].names.sort(), ['MOKOENA THANDI', 'T MOKOENA'], '"T. MOKOENA" is "T MOKOENA"');
  assert.deepStrictEqual(r.items[0].bps.map((b) => [b.who, b.pays[0].amount]), [['Thandi Mokoena', 75], ['Sipho Mokoena', 75], ['Lerato Madeup', 75]]);
  assert.deepStrictEqual(r.counts, { waiting: 12, items: 3, many: 2, other: 1, quiet: 2, quietPayers: 1, junk: 4 });
});

test('careful: an initial that fits two different full names stays apart; the register counts as already linked', () => {
  const suggestions = [sug('pl0000000000000021', 'BP-0007', 'THABO TESTA'), sug('pl0000000000000022', 'BP-0008', 'THANDEKA TESTA'), sug('pl0000000000000023', 'BP-0001', 'T TESTA')];
  const r = P.payerReview({ suggestions, payers: [], members: MEMBERS });
  assert.deepStrictEqual(r.items.map((it) => [it.label, it.bps.map((b) => b.bp)]), [['T TESTA', ['BP-0001']]], 'T TESTA is not joined to either');
  assert.strictEqual(r.quiet.length, 2, 'Thabo and Thandeka each pay only for themselves');
  // The register already says this person pays for BP-0001: a new BP number makes it a payer of two (one item), and the known one shows.
  const payers = [{ id: 'PY-0001', names: ['T MOKOENA'], pays: ['BP-0001'] }];
  const two = P.payerReview({ suggestions: [sug('pl0000000000000024', 'BP-0003', 'THANDI MOKOENA')], payers, members: MEMBERS });
  assert.deepStrictEqual(two.items.map((it) => [it.kind, it.payerIds, it.bps.map((b) => [b.bp, b.linked, b.keys.length])]), [['many', ['PY-0001'], [['BP-0001', true, 0], ['BP-0003', false, 1]]]]);
  // A name variant for the member the register already links: quiet.
  const same = P.payerReview({ suggestions: [sug('pl0000000000000025', 'BP-0001', 'MOKOENA THANDI')], payers, members: MEMBERS });
  assert.deepStrictEqual([same.items.length, same.quiet[0].payerId], [0, 'PY-0001']);
  // The register fits a payer written another way (payerCheck warns as before).
  assert.strictEqual(P.payerCheck(P.lineFacts('Payment Received: Bp0003 Mokoena Thandi'), payers, 'BP-0003').warn, 'Reference says BP-0003 but this account pays for BP-0001');
});

/* ---------- the server ---------- */

const SID = 'demo', S = `societies/${SID}`;
const OWNER = 'o@test.local', A = 'a@test.local';
let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const asRobot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL } }, data: { sid: SID, ...data } });
const links = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/payerLinks/`)).map(([, d]) => d);
const payersNow = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/payers/`)).map(([, d]) => d);
const logs = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, d]) => d);

test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  docs = {
    [S]: { name: 'Demo', levy: 75, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/admins/${A}`]: { email: A, name: 'Admin A', role: 'full', popia: { version: '2' } },
    [`${S}/stats/roster`]: { list: [] },
  };
  for (const [bp, m] of Object.entries(MEMBERS)) docs[`${S}/members/${bp}`] = { bp, ...m, status: 'active', credit: 0, regFee: { status: 'paid' }, calls: {} };
  for (const s of [sug('pl0000000000000001', 'BP-0001', 'T MOKOENA'), sug('pl0000000000000002', 'BP-0002', 'MOKOENA THANDI'),
    sug('pl0000000000000006', 'BP-0006', 'B SAMPLE'), sug('pl0000000000000016', 'BP-0006', 'BONGI SAMPLE'), sug('pl0000000000000008', 'BP-0004', 'BP MADEUP')]) docs[`${S}/payerLinks/${s.key}`] = s;
  env.db = memDb(docs);
});

test('To do gets one item per payer to check, and the counts for "No check needed"; the robot sees the list without members\' names', async () => {
  const r = await adminTodoMore(as(A, {}));
  assert.deepStrictEqual(r.payerLinks.map((it) => [it.kind, it.bps.map((b) => [b.bp, b.who])]), [['many', [['BP-0001', 'Thandi Mokoena'], ['BP-0002', 'Sipho Mokoena']]]]);
  assert.deepStrictEqual(r.payerTidy, { quiet: 2, quietPayers: 1, junk: 1 });
  const robot = await adminPayers(asRobot({}));
  assert.strictEqual(robot.items.length, 1);
  assert.ok(robot.items[0].bps.every((b) => !('who' in b)), 'no member names for Claude');
  assert.strictEqual((await adminPayers(as(A, { bp: 'BP-0002' }))).items.length, 1, 'the member page: the payer that pays for this member');
});

test('one tap confirms one payer for all its BP numbers (one register payer); "Not this one" rejects one BP number', async () => {
  const done = await adminPayerDecide(as(A, { keys: ['pl0000000000000001', 'pl0000000000000002'], decision: 'confirm' }));
  assert.deepStrictEqual([done.id, done.n], ['PY-0001', 2]);
  const [p] = payersNow();
  assert.deepStrictEqual([p.pays, p.names, p.links.map((l) => l.confirmedBy)], [['BP-0001', 'BP-0002'], ['T MOKOENA', 'MOKOENA THANDI'], ['Admin A', 'Admin A']]);
  await adminPayerDecide(as(A, { keys: ['pl0000000000000006'], decision: 'reject', note: 'Not this member' }));
  assert.strictEqual(docs[`${S}/payerLinks/pl0000000000000006`].status, 'rejected');
  await assert.rejects(adminPayerDecide(as(A, { key: 'pl0000000000000008', decision: 'confirm' })), /no payer in this suggestion/, 'junk is never confirmed');
  await assert.rejects(adminPayerDecide(asRobot({ keys: ['pl0000000000000016'], decision: 'confirm' })), /Claude \(the robot\) cannot do this/);
});

test('the tidy: the dry run counts; one full admin links own-name payers and closes junk, each kept; the robot cannot', async () => {
  await assert.rejects(adminPayerTidy(asRobot({})), /Claude \(the robot\) cannot do this/);
  const before = structuredClone(docs);
  const dry = await adminPayerTidy(as(A, { dryRun: true }));
  assert.deepStrictEqual([dry.counts.quiet, dry.counts.junk, dry.counts.items], [2, 1, 1]);
  assert.deepStrictEqual(docs, before, 'a dry run saves nothing');
  const r = await adminPayerTidy(as(A, {}));
  assert.deepStrictEqual([r.linked, r.closed, r.left, r.items], [2, 1, 0, 1]);
  const own = payersNow().find((p) => p.pays.includes('BP-0006'));
  assert.deepStrictEqual([own.pays, own.names, own.links[0].confirmedBy], [['BP-0006'], ['B SAMPLE', 'BONGI SAMPLE'], 'Admin A'], 'two ways of writing one person: one payer');
  assert.deepStrictEqual([docs[`${S}/payerLinks/pl0000000000000008`].status, docs[`${S}/payerLinks/pl0000000000000008`].withdrawnWhy], ['withdrawn', 'No payer in it: only a reference, a bank or one word']);
  assert.deepStrictEqual(['pl0000000000000001', 'pl0000000000000002'].map((k) => docs[`${S}/payerLinks/${k}`].status), ['suggested', 'suggested'], 'the payer of two members still waits for an admin');
  assert.ok(logs().some((l) => l.action === 'Payer list tidied'));
  assert.deepStrictEqual((await adminTodoMore(as(A, {}))).payerTidy, { quiet: 0, quietPayers: 0, junk: 0 });
});

test('a payment confirmed: an own-name payer of no other member is linked at once (and taken off if the payment is undone); another name waits', async () => {
  docs = { ...docs };
  for (const k of Object.keys(docs)) if (k.startsWith(`${S}/payerLinks/`)) delete docs[k];
  docs[`${S}/payments/P-0101`] = { no: 'P-0101', bp: 'BP-0005', amount: 75, status: 'confirmed', paidOn: '2026-12-18', from: 'Bank statement: Payment Received: Bp0005 A Pretend' };
  docs[`${S}/payments/P-0102`] = { no: 'P-0102', bp: 'BP-0004', amount: 75, status: 'confirmed', paidOn: '2026-12-18', from: 'Bank statement: Payment Received: Bp0004 K Madeup' };
  docs[`${S}/payments/P-0103`] = { no: 'P-0103', bp: 'BP-0003', amount: 75, status: 'confirmed', paidOn: '2026-12-18', from: 'Bank statement: Busizwe Phuthuma' };
  env.db = memDb(docs);
  assert.strictEqual(await payerLearn(SID, docs[`${S}/payments/P-0101`]), 1);
  const [own] = payersNow();
  assert.deepStrictEqual([own.pays, own.names, own.links[0].confirmedBy, own.links[0].from.pay], [['BP-0005'], ['A PRETEND'], OWN_NAME.name, 'P-0101']);
  assert.deepStrictEqual(links().map((l) => [l.bp, l.status, l.decidedBy]), [['BP-0005', 'confirmed', OWN_NAME.name]]);
  assert.strictEqual(await payerLearn(SID, docs[`${S}/payments/P-0102`]), 1);
  assert.deepStrictEqual(links().filter((l) => l.status === 'suggested').map((l) => [l.bp, l.payer.name]), [['BP-0004', 'K MADEUP']], 'not the member\'s name: an admin checks');
  assert.strictEqual(await payerLearn(SID, docs[`${S}/payments/P-0103`]), 0, 'the society\'s own name as the reference makes no payer');
  // Undone: the link the rule made from it is taken off, kept with the reason.
  assert.strictEqual(await payerUnlearn(SID, { name: 'Admin A', email: A }, 'P-0101', 'was undone'), 1);
  const after = payersNow().find((p) => p.id === own.id);
  assert.deepStrictEqual([after.pays, after.removedLinks[0].why], [[], 'P-0101 was undone']);
  assert.ok(logs().some((l) => l.action === 'Payer link removed'));
});

test('2.91.2 review: the own-name link refused in its save (another admin decided it first) stays a suggestion, and nothing throws', async () => {
  docs = { ...docs };
  for (const k of Object.keys(docs)) if (k.startsWith(`${S}/payerLinks/`) || k.startsWith(`${S}/payers/`)) delete docs[k];
  docs[`${S}/payments/P-0101`] = { no: 'P-0101', bp: 'BP-0005', amount: 75, status: 'confirmed', paidOn: '2026-12-18', from: 'Bank statement: Payment Received: Bp0005 A Pretend' };
  const base = memDb(docs);
  // The first read of the suggestion in a save is the one that writes it (saveSuggestion); in every later save, another admin has
  // already decided it, so decideOne refuses (an ApiError) and writes nothing. The store itself is not changed.
  let reads = 0;
  env.db = { ...base, runTransaction: (fn) => base.runTransaction((tx) => fn({ ...tx, get: async (r) => {
    const snap = await tx.get(r);
    if (!r.path.includes('/payerLinks/') || ++reads === 1) return snap;
    return { ...snap, exists: true, data: () => ({ ...snap.data(), status: 'confirmed', decidedBy: 'Admin B' }) };
  } })) };
  assert.strictEqual(await learnPayer(SID, docs[`${S}/payments/P-0101`]), 1, 'the refusal is not thrown');
  assert.ok(reads >= 2, 'the own-name confirm was tried');
  assert.deepStrictEqual(links().map((l) => [l.bp, l.status]), [['BP-0005', 'suggested']], 'still a suggestion for an admin');
  assert.deepStrictEqual(payersNow(), [], 'nothing in the register');
  assert.ok(logs().some((l) => l.action === 'Payer link suggested'));
});

/* ---------- the money check: a BP number in the reference wins ---------- */

test('money check: one payer for two members; the line that names its BP number is tied to that member, not the other', () => {
  const ROSTER = [{ bp: 'BP-0126', n: 'Thandi', s: 'Mokoena' }, { bp: 'BP-0007', n: 'Sipho', s: 'Mokoena' }];
  const parsed = parseStatement(['From Date:  01/12/2026  Opening Balance:  R0.00',
    '01/12/2026  Payment Received: Bp-0126 T Mokoena  Payment Received  75.00  75.00',
    '01/12/2026  Payment Received: Bp0007 T Mokoena  Payment Received  75.00  150.00']);
  const pay = (no, bp) => ({ no, bp, amount: 75, paidOn: '2026-12-01', method: 'EFT', k: 'L', bankRef: 'T Mokoena' });
  // The payment of BP-0007 comes first in the list: before 2.36.0 the first line (Bp-0126) was tied to it by the name.
  const r = reconcile({ parsed, figures: { regFee: 65, levy: 75, payments: [pay('P-0207', 'BP-0007'), pay('P-0226', 'BP-0126')] }, roster: ROSTER, coverFrom: '2026-11-23' });
  assert.deepStrictEqual(r.matched.map((m) => [m.line.desc.match(/Bp-?0*(\d+)/)[1], m.nos[0]]), [['126', 'P-0226'], ['7', 'P-0207']]);
  for (const [desc, n] of [['Payment Received: Bp-0126', 126], ['Bp0007 X', 7], ['BP Number 0104', 104], ['Bp 181', 181], ['Payment Received: 0027', 27], ['Payment Received: 294', 294], ['PayShap Payment Received: 294', 294], ['T Mokoena', 0]]) {
    assert.strictEqual(bpIn(desc), n, desc);
  }
});

/* ---------- the admin page ---------- */

test('the card: one payer, its BP numbers with the member and payments; Yes for all, Not this one per BP number; the tidy card and the count', () => {
  const r = P.payerReview({ suggestions: [sug('pl0000000000000001', 'BP-0001', 'T MOKOENA'), sug('pl0000000000000002', 'BP-0002', 'MOKOENA THANDI')], members: MEMBERS });
  const html = payerItemCard(r.items[0], 0);
  assert.match(html, /Paid for <b>2 members<\/b>/);
  assert.match(html, /Yes, pays for all 2/);
  assert.strictEqual((html.match(/data-pnot="0:/g) || []).length, 2);
  assert.match(html, /Thandi Mokoena/);
  assert.ok(!/data-bp="[^"]*"[^>]*data-pnot|data-pnot[^>]*data-bp=/.test(html), 'a reject button never opens the member page');
  const other = payerItemCard({ ...r.items[0], kind: 'other', bps: [r.items[0].bps[0]] }, 1);
  assert.match(other, /The name is not the member's/);
  assert.match(other, /Not this member/);
  assert.strictEqual(tidyCard({ quiet: 0, quietPayers: 0, junk: 0 }), '');
  assert.match(tidyCard({ quiet: 5, quietPayers: 4, junk: 2 }), /4 payers pay only for their own BP number[\s\S]*2 suggestions have no payer in them[\s\S]*Link and close them/);
  const more = { payerLinks: r.items, payerTidy: { quietPayers: 4, junk: 2 } };
  assert.strictEqual(payerWaiting(more), 2);
  assert.strictEqual(todoRows({}, { more }, true, '').find((x) => x.key === 'confirm').parts.payerlinks, 2, 'one per payer, and one for the tidy card');
});
