// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.2, "Approvals: fixes from the owner's first use" (25 Dec 2026): what is ticked goes in batches of the server's limits with how
// far it is; each row says where it stands for this admin (no tick box on a row accepted and waiting for a second admin); why a row was
// not done is kept on the row, in the Approvals log line and in errors/; a repeat is refused with who did it; harmless refusals are
// neutral; two top-ups of one member from two bank lines are not "possible duplicates"; whole-collection reads are kept by their stamp.
// Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { countDb } from './countdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as AP from '../../supabase/functions/api/lib/approvals.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { keptRead, forgetKept } from '../../supabase/functions/api/lib/kept.js';
import { bankTies, tieIndex } from '../../supabase/functions/api/lib/topup.js';
import { tieWaiting } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminApprovals, adminApprovalOpen, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { madeBefore } from './oldprops.mjs';
import { adminTopUp, adminTopUps } from '../../supabase/functions/api/lib/admintopup.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { batchesOf, busyText, sendInBatches, summaryText } from '../../web/admin/apbatch.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const keyOf = (i) => `L${String(i).padStart(16, '0')}`.replace(/^L0/, 'La');
const payNo = (i) => `P-${String(500 + i).padStart(4, '0')}`;
const LIMITS = { step: 25, money: 10, records: 25 };

/* ---------------- the batches (web/admin/apbatch.js, pure) ---------------- */

test('82 ticked go as 25, 25, 25 and 7, with how far it is; Confirm keeps 10 that change money and 25 in all', () => {
  const rows = Array.from({ length: 82 }, (_, i) => ({ key: `prop:Q-${String(i + 4).padStart(4, '0')}`, changes: 'records' }));
  assert.deepStrictEqual(batchesOf('accept', rows, LIMITS).map((b) => b.length), [25, 25, 25, 7]);
  assert.deepStrictEqual(batchesOf('accept', [...rows, rows[0]], LIMITS).flat().length, 82, 'a key ticked twice is sent once');
  assert.strictEqual(busyText('accept', 26, 50, 82), 'Accepting 26–50 of 82…');
  assert.strictEqual(busyText('accept', 1, 7, 7), 'Accepting 7…');
  const mixed = [...Array.from({ length: 14 }, (_, i) => ({ key: `tuw:P-${1000 + i}`, changes: 'money' })), ...Array.from({ length: 16 }, (_, i) => ({ key: `fix:F-${1000 + i}`, changes: 'records' }))];
  const c = batchesOf('confirm', mixed, LIMITS);
  for (const b of c) {
    assert.ok(b.filter((k) => k.startsWith('tuw:')).length <= 10, 'at most 10 that change money');
    assert.ok(b.length <= 25, 'at most 25 in all');
  }
  assert.strictEqual(c.flat().length, 30);
  assert.ok(AP.bulkBlock('confirm', c[0].map((key) => ({ key, changes: key.startsWith('tuw:') ? 'money' : 'records' }))) === '', 'the server takes each batch');
});

test('a batch that does not reach the server stops the run and says what was done', async () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({ key: `prop:Q-${String(i + 1).padStart(4, '0')}`, changes: 'records' }));
  let calls = 0;
  const out = await sendInBatches('accept', rows, LIMITS, async (keys) => {
    calls++;
    if (calls === 2) throw new Error('We could not reach the system. Check your signal.');
    return { results: keys.map((key) => ({ key, ok: true })) };
  });
  assert.strictEqual(calls, 2, 'nothing after the failed batch is sent');
  assert.deepStrictEqual([out.sent, out.n, out.stopped.from, out.stopped.to], [25, 60, 26, 50]);
  assert.match(summaryText('accept', out), /^25 of 60 accepted\. Stopped at 26–50: We could not reach the system\. Check your signal\. Nothing after that was sent/);
  const all = await sendInBatches('accept', rows, LIMITS, async (keys) => ({ results: keys.map((key) => ({ key, ok: true })) }));
  assert.strictEqual(summaryText('accept', all), '60 of 60 accepted');
});

/* ---------------- where a row stands (approvals.js, pure) ---------------- */

test('a row accepted by this admin has no tick and says it waits; another admin gets a tick for Confirm only', () => {
  const a = { name: 'Admin one', email: 'one@test.local', verb: 'Accepted' };
  const row = { key: 'prop:Q-0001', group: 'prop', next: 'confirm', mayConfirm: 'yes' };
  assert.deepStrictEqual(AP.rowState(row, a, 'ONE@test.local'), { state: 'yours', tick: '', chip: 'Accepted by you · waiting for a second admin', whyNot: '', dismiss: false, skipAll: true });
  const b = AP.rowState(row, a, 'two@test.local');
  assert.deepStrictEqual([b.state, b.tick, b.chip, b.skipAll], ['confirm', 'confirm', 'Accepted by Admin · open and confirm', false]);
  const boss = AP.rowState({ ...row, mayConfirm: 'Claude works for you: a different full admin confirms it.' }, a, 'boss@test.local');
  assert.deepStrictEqual([boss.state, boss.tick, boss.skipAll], ['waiting', '', true]);
  // Not to be accepted by this admin (a possible double): no tick, the reason, and Dismiss.
  const blocked = AP.rowState({ key: 'tus:P-0378', group: 'tus', next: 'accept', mayAccept: 'Possible double: R5 was added by hand.' }, null, 'one@test.local');
  assert.deepStrictEqual([blocked.state, blocked.tick, blocked.dismiss, blocked.skipAll], ['blocked', '', true, true]);
  // Refused the last time: ticked only by hand ("Tick all" skips it); a harmless reason is calm.
  const r = AP.rowState({ key: 'tus:P-0564', group: 'tus', next: 'accept', mayAccept: 'yes' }, null, 'one@test.local', { why: 'Possible duplicate: P-0001 already has R5.' });
  assert.deepStrictEqual([r.state, r.tick, r.skipAll, r.calm, r.dismiss], ['refused', 'accept', true, false, true]);
  const h = AP.rowState({ key: 'prop:Q-0002', group: 'prop', next: 'accept', mayAccept: 'yes' }, null, 'one@test.local', { why: 'Q-0002 was already accepted by Admin two: waiting for a second admin to confirm it.' });
  assert.deepStrictEqual([h.calm, h.dismiss], [true, false]);
});

test('a refusal counts for 12 hours, for the admin who was refused, for the same version of the record', () => {
  const list = [{ email: 'one@test.local', step: 'accept', why: 'No.', at: ago(0.1), v: 'v1' }];
  assert.deepStrictEqual(AP.refusedFresh(list, 'one@test.local', 'v1', NOW).why, 'No.');
  assert.strictEqual(AP.refusedFresh(list, 'two@test.local', 'v1', NOW), null);
  assert.strictEqual(AP.refusedFresh(list, 'one@test.local', 'v2', NOW), null, 'the record changed: try again');
  assert.strictEqual(AP.refusedFresh(list, 'one@test.local', 'v1', NOW + DAY), null);
});

test('why rows were not done: grouped, record numbers only, never an admin\'s name; harmless ones are known', () => {
  const bad = [
    { key: 'tus:P-0564', error: 'Possible duplicate: BP-0901 already has P-1019 for R5 (recorded by Thandi Nkosi, less than an hour ago). Look first.' },
    { key: 'tus:P-0644', error: 'Possible duplicate: BP-0902 already has P-1021 for R5 (recorded by Thandi Nkosi, less than an hour ago). Look first.' },
    { key: 'tus:P-0378', error: 'Possible double: R5 was added by hand as money paid ahead on 2026-11-30 by Sipho Dlamini.' },
  ];
  const text = AP.refusalText(bad);
  assert.match(text, /^not: P-0564, P-0644 \(Possible duplicate: … already has … for R5 \(recorded by an admin, less than an hour ago\)\); P-0378 \(Possible double: R5 was added by hand as money paid ahead on 2026-11-30 by an admin\)$/);
  assert.doesNotMatch(text, /Thandi|Sipho|Nkosi|Dlamini/);
  assert.deepStrictEqual(AP.refusalGroups(bad).map((g) => g.ids), [['P-0564', 'P-0644'], ['P-0378']]);
  assert.strictEqual(AP.shortWhy('Kept for Claude to fix.'), 'Kept for Claude to fix', 'Claude stays Claude');
  // The security review of #343: any name after "by" or "for", whatever its case or script, and emails.
  for (const [t, want] of [
    ['Possible duplicate: P-0001 for R5 (recorded by thandi nkosi, less than an hour ago). Look.', 'Possible duplicate: P-0001 for R5 (recorded by an admin, less than an hour ago)'],
    ['Recorded by THANDI NKOSI: look first', 'Recorded by an admin: look first'],
    ['Recorded by Ñandé Ölçü (today)', 'Recorded by an admin (today)'],
    ['Asked by Зоя Иванова', 'Asked by an admin'],
    ['Recorded by someone@example.com, less than an hour ago', 'Recorded by an admin, less than an hour ago'],
    ['A note from x.y@example.org', 'A note from an admin'],
    ['Recorded by T. Mokoena, less than an hour ago. Look.', 'Recorded by an admin, less than an hour ago'],
    ['R5 was added by hand on 2026-11-30 by sipho', 'R5 was added by hand on 2026-11-30 by an admin'],
    ['Kept for P-0001 and for BP-0002', 'Kept for P-0001 and for BP-0002'],
  ]) assert.strictEqual(AP.shortWhy(t), want, t);
  for (const t of ['Q-0001 was already accepted by Admin one: waiting for a second admin to confirm it.', 'You accepted Q-0001. A different full admin must confirm it.', 'Q-0003 is confirmed now.']) assert.ok(AP.harmless(t), t);
  for (const t of ['Possible duplicate: P-0001 already has R5.', 'Open it first (tap its line).', 'Claude works for you: a different full admin confirms it.']) assert.ok(!AP.harmless(t), t);
  assert.strictEqual(AP.batchLine('accepted', [{ ok: true }, { ok: true }, { ok: false }]), '2 accepted · 1 not done');
});

/* ---------------- two top-ups of one member, each from its own bank line (rules.js) ---------------- */

test('two top-ups of two payments of one member, each from its own bank line, are not a possible duplicate', () => {
  const t1 = { no: 'P-1019', bp: 'BP-0901', amount: 5, status: 'to-check', paidOn: day(2), receivedAt: ago(0.01), topUpOf: 'P-0288', topUp: { key: 'La000000000000001', ties: [{ key: 'La000000000000001' }] } };
  const t2 = { no: 'P-1030', bp: 'BP-0901', amount: 5, status: 'to-check', paidOn: day(1), receivedAt: ago(0), topUpOf: 'P-0564', topUp: { key: 'La000000000000002', ties: [{ key: 'La000000000000002' }] } };
  assert.ok(rules.ownLineTopUps(t1, t2));
  assert.deepStrictEqual(rules.possibleDoubles(t2, [t1]), [], 'asked from two lines: two monies');
  assert.deepStrictEqual(rules.secondPayments(t2, [t1]), []);
  // The same line, a slip with no line, or two top-ups of the same payment: still looked at.
  assert.ok(!rules.ownLineTopUps(t1, { ...t2, topUp: { key: 'La000000000000001' } }));
  assert.ok(!rules.ownLineTopUps(t1, { ...t2, topUp: { basis: 'slip' } }));
  assert.ok(!rules.ownLineTopUps(t1, { ...t2, topUpOf: 'P-0288' }));
  assert.strictEqual(rules.possibleDoubles({ ...t2, topUp: { basis: 'slip' } }, [t1]).length, 1);
});

test('on the store: a member paid R80 twice, both captured as R75; both R5 top-ups are asked (the second was a "possible duplicate")', async () => {
  const KA = 'La000000000000001', KB = 'La000000000000002';
  const docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true }),
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], family: [] },
    [`${S}/private/counters`]: { nextPay: 1 },
  };
  for (const [no, k, d] of [['P-0288', KA, 4], ['P-0564', KB, 2]]) {
    docs[`${S}/payments/${no}`] = { no, bp: 'BP-0001', amount: 75, status: 'confirmed', method: 'EFT', paidOn: day(d), items: [], applied: { paid: [], credit: 75, roundup: 0, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } }, receivedAt: ago(d), decidedAt: ago(d), decidedBy: 'Admin two' };
    docs[`${S}/statementLines/${k}`] = { key: k, d: day(d), desc: 'BP0001 INVENTED', amount: 80, payNos: [no], bp: 'BP-0001', how: 'admin' };
    docs[`${S}/bankLines/${k}`] = { key: k, d: day(d), desc: 'BP0001 INVENTED', in: 80, out: 0, fee: 0, bal: 80 };
  }
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {} }; env.waitUntil = null; forgetKept();
  const a = await adminTopUp(as('one', { no: 'P-0288', total: 80 }));
  const b = await adminTopUp(as('one', { no: 'P-0564', total: 80 }));
  assert.deepStrictEqual([a.diff, b.diff], [5, 5]);
  assert.notStrictEqual(a.payNo, b.payNo);
  // Asked again: refused with who asked and that it waits.
  await assert.rejects(adminTopUp(as('two', { no: 'P-0564', total: 80 })), /a top-up of P-0564, is waiting for a check: already asked by Admin one, waiting for a second admin/);
  // The security review of #343: a page gets the name and "you", never an email; Claude gets neither.
  const one = await adminTopUps(as('one', { no: 'P-0564' })), two = await adminTopUps(as('two', { no: 'P-0564' }));
  assert.deepStrictEqual([one.open, one.openBy, one.openByYou, two.openByYou], [b.payNo, 'Admin one', true, false]);
  const list = await adminTopUps(as('one', {}));
  const rowB = list.rows.find((r) => r.no === 'P-0564');
  assert.ok(rowB && rowB.open === b.payNo && rowB.openByYou === true, JSON.stringify(list.rows));
  for (const x of [one, two, list]) assert.doesNotMatch(JSON.stringify(x), /@test\.local|openByEmail/, 'no email to a page');
  const bot = await adminTopUps(robot({ no: 'P-0564' })), botList = await adminTopUps(robot({}));
  for (const x of [bot, botList]) assert.doesNotMatch(JSON.stringify(x), /Admin one|Admin two|@test\.local|openBy/, `no name or email to Claude: ${JSON.stringify(x)}`);
  assert.strictEqual(bot.open, b.payNo, 'Claude still sees that one waits');
});

/* ---------------- kept reads and the tie index ---------------- */

test('a whole collection read is kept while its stamp is the same; any change reads again; each caller gets its own copy', async () => {
  const docs = { [`${S}/bankLines/La1`]: { key: 'La1', in: 75 }, [`${S}/bankLines/La2`]: { key: 'La2', in: 80 } };
  const c = countDb(docs);
  env.db = c.db; forgetKept();
  const read = () => env.db.collection(`${S}/bankLines`).get().then((s) => s.docs);
  const one = await keptRead(`${S}/bankLines`, 'all', read);
  assert.deepStrictEqual([one.length, c.n.docsRead, c.n.stamps], [2, 2, 1]);
  one[0].data().in = 1; one.reverse();
  const two = await keptRead(`${S}/bankLines`, 'all', read);
  assert.deepStrictEqual([c.n.docsRead, c.n.stamps, two[0].data().key, two[0].data().in], [2, 2, 'La1', 75], 'only the stamp is read; nothing changed by the first caller');
  docs[`${S}/bankLines/La3`] = { key: 'La3', in: 90 };
  const three = await keptRead(`${S}/bankLines`, 'all', read);
  assert.deepStrictEqual([three.length, c.n.docsRead], [3, 5], 'a new record: read again');
  env.db = memDb({}); // a store with no stamp: always a plain read
  assert.deepStrictEqual((await keptRead(`${S}/bankLines`, 'all', async () => ['x'])), ['x']);
});

test('the tie index answers as bankTies did, payment by payment', () => {
  const lines = [{ key: 'La1', d: day(3), in: 80 }, { key: 'La2', d: day(2), in: 75 }, { key: 'La3', d: day(1), in: 150 }];
  const bank = { La1: { key: 'La1', payNos: ['P-0001'] }, La2: { key: 'La2', payNos: ['P-0002', 'P-0003'] }, La3: { key: 'La3', payNos: ['P-0004'] } };
  const deposits = [{ id: 'D1', payNo: 'P-0004', status: 'assigned', key: 'La3' }];
  const ix = tieIndex(deposits, lines, bank);
  for (const no of ['P-0001', 'P-0002', 'P-0003', 'P-0004', 'P-0009']) assert.deepStrictEqual(ix(no), bankTies(no, deposits, lines, bank), no);
});

test('a likely tie whose line or payment is already asked is not asked again, and says who asked', () => {
  const busy = [{ no: 'F-0007', by: 'Admin one', byEmail: 'one@test.local', keys: new Set(['La1']), payNos: new Set(['P-0001']) }];
  assert.strictEqual(tieWaiting({ keys: ['La1'], payNos: ['P-0009'] }, busy, 'two@test.local'), 'already asked by Admin one (F-0007), waiting for a second admin');
  assert.strictEqual(tieWaiting({ keys: ['La9'], payNos: ['P-0001'] }, busy, 'one@test.local'), 'already asked by you (F-0007), waiting for a second admin');
  assert.strictEqual(tieWaiting({ keys: ['La9'], payNos: ['P-0009'] }, busy), '');
});

/* ---------------- the inbox on the in-memory store, as the owner used it ---------------- */

/**
 * 40 payments waiting, each a R2 bank test on its own saved line (Claude proposed turning each down: declinePending, code test; since
 * 2.91.7 Claude makes no new ones, so they are made as before 2.91.7, oldprops.mjs).
 */
function world(n = 40) {
  const docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true }),
    [`${S}/admins/rec@test.local`]: adm('rec'),
    [`${S}/private/proposals`]: { on: true, kinds: { declinePending: { on: true } } },
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Also', surname: 'Invented', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], family: [] },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0002', n: 'Also', s: 'Invented' }] },
    [`${S}/private/counters`]: { nextPay: 900, nextOther: 0 },
    [`${S}/stats/statements`]: { list: [{ from: day(14), to: day(1) }] },
    [`${S}/bankStatements/${day(14)}_${day(1)}`]: { id: `${day(14)}_${day(1)}`, from: day(14), to: day(1), count: n, keys: Array.from({ length: n }, (_, i) => keyOf(i + 1)) },
  };
  for (let i = 1; i <= n; i++) {
    const k = keyOf(i), no = payNo(i);
    docs[`${S}/payments/${no}`] = { no, bp: 'BP-0002', amount: 2, status: 'to-check', method: 'EFT', paidOn: day(9), items: [], recordedBy: 'rec@test.local', receivedAt: ago(9), source: 'statement' };
    docs[`${S}/bankLines/${k}`] = { key: k, d: day(9), desc: 'BP0002 PAYMENT RECEIVED', in: 2, out: 0, fee: 0, bal: 500 + i };
    docs[`${S}/statementLines/${k}`] = { key: k, d: day(9), desc: 'BP0002 PAYMENT RECEIVED', amount: 2, payNos: [no], bp: 'BP-0002', how: 'admin' };
  }
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
  forgetKept();
  return docs;
}
const propose = async (n) => {
  const out = [];
  for (let i = 1; i <= n; i++) out.push((await madeBefore('demo', { kind: 'declinePending', payNo: payNo(i), code: 'test', lineKey: keyOf(i), reason: `bank line ${day(9)} R2 is a test` })).no);
  return out;
};
const logs = (docs, action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
const errorsOf = (docs) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/errors/`)).map(([, d]) => d);

test('the owner\'s sequence: 18, 13, 1, 2, 10 and 1 accepted one batch at a time; then all of them waiting show no tick for him', async () => {
  const docs = world(45);
  const nos = await propose(45);
  let r = await adminApprovals(as('boss', {}));
  // A turn-down proposal (as Q-0119) shows with Accept and is in "Accept all".
  const first = r.rows.find((x) => x.key === `prop:${nos[0]}`);
  assert.deepStrictEqual([first.state, first.tick, first.skipAll], ['accept', 'accept', false], JSON.stringify(first));
  let at = 0;
  for (const n of [18, 13, 1, 2, 10, 1]) {
    const keys = nos.slice(at, at + n).map((q) => `prop:${q}`);
    const out = await adminApprovalsDecide(as('boss', { step: 'accept', keys }));
    assert.strictEqual(out.done, n, JSON.stringify(out.results.filter((x) => !x.ok)));
    at += n;
  }
  assert.deepStrictEqual(logs(docs, 'Approvals').map((l) => l.details.split(':')[0]), ['18 of 18 accepted', '13 of 13 accepted', '1 of 1 accepted', '2 of 2 accepted', '10 of 10 accepted', '1 of 1 accepted']);
  assert.strictEqual(errorsOf(docs).length, 0, 'nothing went wrong, nothing is kept as a problem');
  r = await adminApprovals(as('boss', {}));
  const mine = r.rows.filter((x) => x.group === 'prop');
  assert.strictEqual(mine.length, 45);
  // 2.88.9: a tick for taking his accept back only (Take back my accept), never for Accept, Confirm or Turn down.
  assert.ok(mine.every((x) => x.state === 'yours' && x.tick === 'unaccept' && x.chip === 'Accepted by you · waiting for a second admin'), JSON.stringify(mine[0]));
  // Another admin: a tick for Confirm, and the chip names who accepted.
  const other = (await adminApprovals(as('two', {}))).rows.find((x) => x.key === `prop:${nos[0]}`);
  assert.deepStrictEqual([other.state, other.tick, other.chip], ['confirm', 'confirm', 'Accepted by Admin · open and confirm']);
  // A second Accept of the same rows (an old page): refused with who did it, marked harmless, not a problem in errors/.
  const again = await adminApprovalsDecide(as('two', { step: 'accept', keys: [`prop:${nos[0]}`] }));
  assert.match(again.results[0].error, new RegExp(`${nos[0]} was already accepted by Admin boss: waiting for a second admin to confirm it`));
  assert.strictEqual(again.results[0].harmless, true);
  // Confirm by the admin who accepted (the old page offered it, and he had opened it): refused, harmless.
  await adminApprovalOpen(as('boss', { key: `prop:${nos[1]}` }));
  const self = await adminApprovalsDecide(as('boss', { step: 'confirm', keys: [`prop:${nos[1]}`] }));
  assert.strictEqual(self.results[0].ok, false);
  assert.strictEqual(self.results[0].harmless, true, self.results[0].error);
});

test('82 ticked go through in batches of 25 one after another; a row refused is kept on the row, in the log line and in errors/', async () => {
  const docs = world(30);
  const nos = await propose(30);
  // One payment was decided by hand meanwhile: its row is refused.
  docs[`${S}/payments/${payNo(3)}`].status = 'confirmed';
  const rows = nos.map((q) => ({ key: `prop:${q}`, changes: 'records' }));
  const sizes = [];
  const out = await sendInBatches('accept', rows, LIMITS, async (keys) => { sizes.push(keys.length); return adminApprovalsDecide(as('one', { step: 'accept', keys })); });
  assert.deepStrictEqual(sizes, [25, 5]);
  assert.strictEqual(out.stopped, null);
  const bad = out.results.filter((x) => !x.ok);
  assert.deepStrictEqual(bad.map((x) => x.key), [`prop:${nos[2]}`], JSON.stringify(bad));
  assert.ok(!bad[0].harmless, `a real "no" stays red: ${bad[0].error}`);
  const lines = logs(docs, 'Approvals').map((l) => l.details);
  assert.match(lines[0], new RegExp(`^24 of 25 accepted: .* · not: ${nos[2]} \\(`));
  assert.match(lines[1], /^5 of 5 accepted/);
  const errs = errorsOf(docs);
  assert.strictEqual(errs.length, 1);
  assert.deepStrictEqual([errs[0].level, errs[0].fn, errs[0].screen], ['refusal', 'adminApprovalsDecide', 'inbox']);
  assert.match(errs[0].message, new RegExp(`^Approvals accept: 1 not done \\(${nos[2]}\\)`));
  const row = (await adminApprovals(as('one', {}))).rows.find((x) => x.key === `prop:${nos[2]}`);
  assert.ok(!row || row.state === 'refused' || row.state === 'blocked', JSON.stringify(row));
  if (row && row.state === 'refused') assert.strictEqual(row.skipAll, true, '"Tick all" leaves it out');
});

test('a refusal is kept only on a row whose record exists, and more than 25 keys are refused before anything is read', async () => {
  const docs = world(2);
  const nos = await propose(1);
  const out = await adminApprovalsDecide(as('one', { step: 'accept', keys: [`prop:${nos[0]}`, 'prop:Q-0999', 'tus:P-0999'] }));
  assert.deepStrictEqual(out.results.map((x) => x.ok), [true, false, false]);
  const kept = Object.keys(docs).filter((p) => p.startsWith(`${S}/approvalOpens/`));
  assert.ok(kept.every((p) => !/Q-0999|P-0999/.test(p)), kept.join(', '));
  const many = Array.from({ length: 26 }, (_, i) => `prop:Q-${String(i + 100).padStart(4, '0')}`);
  await assert.rejects(adminApprovalsDecide(as('one', { step: 'accept', keys: many })), /At most 25 at a time/);
});

test('the stamp of kept reads says which documents it counted (migration 20261225120000)', () => {
  const sql = src('supabase/migrations/20261225120000_doc_stamp_paths.sql');
  assert.match(sql, /'p', coalesce\(sum\(hashtext\(path\)::bigint\), 0\)/);
  assert.match(sql, /'h', coalesce\(bit_xor\(hashtext\(path \|\| ':' \|\| version::text\)\), 0\)/);
  assert.match(sql, /'n', count\(\*\)[\s\S]*'v', coalesce\(sum\(version\), 0\)[\s\S]*'at', max\(updated_at\)/, 'the old keys stay');
  assert.match(sql, /revoke all on function public\.doc_stamp\(text\[\], text\[\]\) from public, anon, authenticated;/);
  assert.match(sql, /grant execute on function public\.doc_stamp\(text\[\], text\[\]\) to service_role;/);
});

/* ---------------- the pages ---------------- */

test('the inbox page: no tick box on a row that cannot be acted on, batches with progress, one tidy summary, harmless reasons neutral', () => {
  const p = src('web/admin/approvals.js');
  assert.match(p, /import \{ sendInBatches, summaryText, afterStopText, isMark \} from '\.\/apbatch\.js'/);
  assert.match(p, /const tickable = \(r\) => !!r\.tick/);
  assert.match(p, /const goesNow = \(r\) => tickable\(r\) && !r\.skipAll/);
  assert.match(p, /waiting for a second admin/);
  assert.match(p, /not done/);
  assert.match(p, /x\.harmless/);
  assert.match(p, /data-apdismiss/);
  assert.match(src('web/admin/sw.js'), /'apbatch\.js'/);
  // The other places that leave something waiting for a second admin say so, and do not offer the same action again.
  assert.match(src('web/admin/todoitems.js'), /Approved by you · waiting for a second admin/);
  assert.match(src('web/admin/todoitems.js'), /Asked by you · waiting for a second admin/);
  assert.match(src('web/admin/topup.js'), /waiting for a second admin/);
  assert.match(src('web/admin/bankgap.js'), /t\.waiting/);
  assert.match(src('web/admin/super.js'), /p\.waiting/);
  assert.match(src('web/admin/payouts.js'), /Approved by you · waiting for the other approvers/);
});
