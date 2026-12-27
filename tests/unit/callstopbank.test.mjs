// 2.76.0: stopping a wrongly approved request (callstop.js) and the bank. What the bank shows does not change when a contribution is
// stopped: every tie stays on its payment (one line, one line for two members, two lines as one payment, a cash batch, a deposit of the
// money check, a seen mark, a correction of money out), so Bank vs app says the same before and after. The bank line repair, and a new
// tie, still work on such a payment. Invented members, lines and money only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import * as cs from '../../supabase/functions/api/lib/callstop.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminBankGap } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminBankSplit, adminBankGroup, adminOtherCorrect } from '../../supabase/functions/api/lib/adminbankfix.js';
import { adminCashBatch, adminCashBatches } from '../../supabase/functions/api/lib/admincash.js';
import { adminBankRepair, adminBankRepairSuggest } from '../../supabase/functions/api/lib/adminbankrepair.js';
import { moneyChecks, notSeenInBank } from '../../supabase/functions/api/lib/nightcheck.js';
import { withFullCredit } from '../../supabase/functions/api/lib/credits.js';

const SID = 'demo', S = `societies/${SID}`, DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const O = 'o@test.local', A = 'a@test.local', B = 'b@test.local', CASH = 'Cash to an admin';
let docs, bal, lines;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const M = (n) => docs[`${S}/members/BP-00${n}`], P = (n) => docs[`${S}/payments/P-00${n}`];
const list = (c) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${c}/`) && p.split('/').length === 4).map(([, d]) => d);
/** A bank line of the invented statement, dated `ago` days ago. */
const line = (n, inn, out, desc) => { bal += Math.round((inn - out) * 100); const l = { d: day(n), in: inn, out, fee: 0, bal: bal / 100, desc }, key = lineKey(l); lines.push({ ...l, key }); return key; };
const tie = (key, nos, amount, more = {}) => { docs[`${S}/statementLines/${key}`] = { key, d: lines.find((l) => l.key === key).d, amount, payNos: nos.map((n) => `P-00${n}`), bp: P(nos[0]).bp, by: 'Admin B', ...more }; };
async function pay(n, bp, amount, items, more = {}) {
  docs[`${S}/payments/P-00${n}`] = { no: `P-00${n}`, bp: `BP-00${bp}`, amount, items, paidOn: day(4), method: 'EFT', status: 'to-check', receivedAt: ago(4), file: 'x', ...more };
  await adminDecidePayment(as(B, { no: `P-00${n}`, decision: 'confirmed' }));
}
const fix = (no, email = B) => adminFixDecide(as(email, { no, decision: 'confirmed' }));
const stopIt = async () => { const r = await fix((await cs.adminStopCall(as(A, { no: 'C-0005', op: 'ask', reason: 'Approved by mistake' }))).no); assert.ok(r.result.done, JSON.stringify(r.result)); return r.result; };
/** Bank vs app as the admins read it, and everything saved about the bank. */
const bank = async () => structuredClone({ gap: await adminBankGap(as(B, {})), batches: await adminCashBatches(as(B, {})),
  saved: Object.fromEntries(['statementLines', 'bankLines', 'deposits', 'cashBatches', 'payerMemory', 'payers', 'bankStatements', 'others', 'ledger'].map((c) => [c, list(c)])) });
const checks = () => moneyChecks({ society: docs[S], members: withFullCredit(list('members').map((m) => structuredClone(m)), list('credits')), payments: list('payments'), ledger: list('ledger'), requests: list('requests'), calls: list('calls'), boosts: list('boosts'),
  others: list('others'), deposits: list('deposits'), statementLines: list('statementLines'), statements: docs[`${S}/stats/statements`].list, bankStatements: list('bankStatements'), bankLines: list('bankLines'), payerMemory: list('payerMemory'), outBookings: [], bankOut: [], outside: { on: true, count: 0, list: [] }, backup: { at: new Date(NOW) } }, { now: NOW }).checks;
/** The nightly checks that are not ok, without the two that list what is still to be found in the bank. */
const bad = () => checks().filter((c) => c.status !== 'ok' && !['statement', 'bank'].includes(c.id)).map((c) => `${c.id}: ${JSON.stringify(c.items)}`);
const unseen = () => notSeenInBank({ payments: list('payments'), deposits: list('deposits'), statementLines: list('statementLines') }, NOW).payments.map((p) => p.no).sort();

let ONE, SPLIT, G1, G2, BATCH, DEP, FREE, OUT;
test.beforeEach(async () => {
  env.secret = async () => 'unit-test-pepper'; env.files = { upload: async () => {} };
  bal = 100000; lines = [];
  const admin = (email, name, more = {}) => ({ email, name, role: 'full', popia: { version: '2' }, ...more });
  docs = {
    [S]: { name: 'Demo', levy: 75, payout: 15000, popiaVersion: '2', supportOpen: true },
    [`${S}/admins/${O}`]: admin(O, 'Owner Person', { super: true }), [`${S}/admins/${A}`]: admin(A, 'Admin A'), [`${S}/admins/${B}`]: admin(B, 'Admin B'),
    [`${S}/calls/L-0009`]: { id: 'L-0009', amount: 75, open: true, person: 'Gogo Invented', requestNo: 'C-0005', bp: 'BP-0010', openedAt: ago(6), due: ago(1) },
    [`${S}/requests/C-0005`]: { no: 'C-0005', bp: 'BP-0010', member: 'Made Up', person: 'Gogo Invented', personId: 'k1', dateOfDeath: day(8), status: 'approved', callId: 'L-0009', approvedAt: ago(6), approvedBy: 'Admin B', approvedByEmail: B, phoned: true },
    [`${S}/private/calls/requests/C-0005`]: { callId: 'L-0009', requestNo: 'C-0005' }, [`${S}/private/counters`]: { nextCall: 9, nextPayment: 90 },
    [`${S}/private/line`]: { waiting: [], callId: 'L-0009' }, [`${S}/stats/roster`]: { list: [] },
  };
  for (let n = 10; n < 22; n++) docs[`${S}/members/BP-00${n}`] = { bp: `BP-00${n}`, name: 'Made', surname: `Up${n}`, cell: `08200000${n}`, status: 'active', joinedAt: ago(300), credit: 0, creditLog: [], calls: {}, family: [] };
  M(10).family = [{ id: 'k1', name: 'Gogo Invented', relationship: 'parent', requestNo: 'C-0005', deceasedAt: day(8) }];
  env.db = memDb(docs);

  ONE = line(5, 75, 0, 'PAYMENT RECEIVED ONE INVENTED'); SPLIT = line(5, 150, 0, 'PAYMENT RECEIVED FOR TWO INVENTED');
  G1 = line(5, 40, 0, 'PAYMENT RECEIVED PART ONE'); G2 = line(4, 35, 0, 'PAYMENT RECEIVED PART TWO');
  BATCH = line(4, 150, 0, 'CASH DEPOSIT TOWN'); DEP = line(4, 160, 0, 'PAYMENT RECEIVED DEPOSIT INVENTED');
  FREE = line(4, 75, 0, 'PAYMENT RECEIVED BP0019'); OUT = line(3, 0, 380, 'TRANSFER PRINTING INVENTED');
  const st = `${day(7)}_${day(2)}`;
  docs[`${S}/stats/statements`] = { list: [{ from: day(7), to: day(2), opening: 1000, closing: bal / 100 }] };
  docs[`${S}/bankStatements/${st}`] = { id: st, from: day(7), to: day(2), keys: lines.map((l) => l.key), count: lines.length };
  for (const l of lines) docs[`${S}/bankLines/${l.key}`] = { ...l, st };

  await pay(11, 11, 75, ['L-0009']); tie(ONE, [11], 75);
  await pay(12, 12, 75, ['L-0009']); await pay(13, 13, 75, ['L-0009']); tie(SPLIT, [12, 13], 150, { shares: { 'P-0012': 75, 'P-0013': 75 }, how: 'split' });
  await pay(14, 14, 75, ['L-0009']); tie(G1, [14], 40, { how: 'group' }); tie(G2, [14], 35, { how: 'group' });
  await pay(15, 15, 75, ['L-0009'], { method: CASH }); await pay(16, 16, 75, ['L-0009'], { method: CASH });
  await pay(17, 17, 160, ['L-0009']); docs[`${S}/deposits/d1`] = { id: 'd1', status: 'assigned', payNo: 'P-0017', bp: 'BP-0017', date: day(4), amount: 160, lineKey: DEP, at: ago(4) };
  // Claude's mark: P-0018 not confirmed by a person (so not seen), P-0020 confirmed.
  await pay(18, 18, 75, ['L-0009']); P(18).seenOnStatement = { robot: true, from: day(7), to: day(2) };
  await pay(20, 20, 75, ['L-0009']); P(20).seenOnStatement = { robot: true, from: day(7), to: day(2), ok: { by: 'Admin B' } };
  await pay(19, 19, 75, ['L-0009']); // its line (FREE) is not tied yet
  docs[`${S}/payerMemory/m1`] = { id: 'm1', bp: 'BP-0019', sig: 'made up', n: 2 };
  docs[`${S}/others/M-0003`] = { no: 'M-0003', dir: 'out', amount: 400, day: day(3), reason: 'Printing', bankRef: 'PRINT', status: 'confirmed' };
  docs[`${S}/ledger/oth-M-0003`] = { id: 'oth-M-0003', dir: 'out', kind: 'other', amount: 400, cents: true, day: day(3), ref: 'M-0003' };
});

test('Bank vs app says exactly the same before and after a stop, and every tie stays', async () => {
  // The cash batch and the correction of money out are made the way admins make them.
  await adminCashBatch(as(B, { op: 'make', payNos: ['P-0015', 'P-0016'], day: day(4) }));
  const askTie = await adminCashBatch(as(B, { op: 'ask', no: 'CB-1001', key: BATCH }));
  await fix(askTie.no, A);
  await fix((await adminOtherCorrect(as(A, { no: 'M-0003', how: 'correct', amount: 380, key: OUT, st: `${day(7)}_${day(2)}`, reason: 'The bank shows R380' }))).no);
  assert.deepStrictEqual(docs[`${S}/statementLines/${BATCH}`].payNos, ['P-0015', 'P-0016']);

  const before = await bank(), seen = unseen(), bankCheck = (id) => checks().find((c) => c.id === id);
  const was = Object.fromEntries(checks().map((c) => [c.id, [c.status, c.items, c.note]]));
  assert.ok(before.gap.gap.groups.some((g) => g.rows.length), 'there is something to compare');
  assert.ok(before.gap.gap.ties.some((t) => t.payNos.includes('P-0019')), 'the line of P-0019 is suggested for it');
  const r = await stopIt();
  assert.deepStrictEqual([r.members, r.total], [10, 750], 'the R85 above one contribution was money paid ahead already');
  assert.strictEqual(M(17).credit, 160);
  assert.deepStrictEqual(await bank(), before);
  assert.deepStrictEqual(unseen(), seen, 'the same payments are not seen in the bank yet');
  for (const [id, x] of Object.entries(was)) if (id !== 'stopped') assert.deepStrictEqual([bankCheck(id).status, bankCheck(id).items, bankCheck(id).note], x, id);
  assert.strictEqual(bankCheck('stopped').status, 'ok');
  assert.deepStrictEqual(ledger.ledgerCheck(list('ledger'), list('payments'), list('requests'), { others: list('others') }), { ok: true, missing: [], wrong: [], extra: [] });
});

test('after a stop, lines are tied to its payments and split across members as any other; nothing goes to the stopped contribution', async () => {
  await stopIt();
  const credit = () => Object.fromEntries(list('members').map((m) => [m.bp, m.credit])), was = credit();
  // Two lines are tied to the confirmed payment for the stopped contribution (two full admins).
  delete docs[`${S}/statementLines/${G1}`]; delete docs[`${S}/statementLines/${G2}`];
  await fix((await adminBankGroup(as(A, { keys: [G1, G2], payNo: 'P-0014' }))).no);
  assert.deepStrictEqual(docs[`${S}/statementLines/${G2}`].payNos, ['P-0014']);
  assert.deepStrictEqual(credit(), was, 'a tie moves no money');
  // A line split now makes payments that wait; confirmed, nothing goes to the stopped contribution.
  delete docs[`${S}/statementLines/${SPLIT}`]; for (const n of [12, 13]) delete docs[`${S}/payments/P-00${n}`], delete docs[`${S}/ledger/pay-P-00${n}`];
  const s = await adminBankSplit(as(A, { key: SPLIT, parts: [{ bp: 'BP-0021', amount: 75 }, { bp: 'BP-0010', amount: 75 }] }));
  for (const no of s.payNos) await adminDecidePayment(as(B, { no, decision: 'confirmed' }));
  assert.deepStrictEqual([M(21).credit, M(10).credit, M(21).calls, M(10).calls], [75, 75, {}, {}]);
});

test('bank line repair on a payment for a stopped contribution: the line moves, and the copy is undone from the money that came back', async () => {
  // BP-0011 sent the same R75 twice, the second time four days later (so the app did not ask about it): P-0021 was confirmed for L-0009
  // too, and became money paid ahead. The bank line belongs to P-0021.
  await pay(21, 11, 75, ['L-0009'], { paidOn: day(0), receivedAt: ago(0) });
  assert.strictEqual(M(11).credit, 75);
  assert.deepStrictEqual(bad(), [], 'the made-up records agree before');
  await stopIt();
  assert.strictEqual(M(11).credit, 150);
  await adminBankRepairSuggest(as(B, { rows: [
    { kind: 'move', payNo: 'P-0021', lineKey: ONE, fromPayNo: 'P-0011', toPayNo: 'P-0021', evidence: 'line R75, same date as P-0021' }] }));
  const m = await adminBankRepair(as(O, { reason: 'Nightly bank check' }));
  assert.deepStrictEqual((await fix(m.no)).result.moved.map((x) => [x.from, x.to]), [['P-0011', 'P-0021']]);
  assert.strictEqual(M(11).credit, 150, 'moving a line moves no money');
  // P-0011 paid L-0009 before it was stopped: undone as the copy, the R75 that came back is taken off, and nothing else.
  await adminBankRepairSuggest(as(B, { rows: [{ kind: 'undo', payNo: 'P-0011', sameAs: 'P-0021', evidence: 'same line as P-0021' }] }));
  const dry = await adminBankRepair(as(O, { dryRun: true }));
  assert.deepStrictEqual([dry.okRows.map((x) => [x.payNo, x.took, x.owes, x.holdsBack]), dry.hand], [[['P-0011', 75, [], []]], []]);
  const u = (await fix((await adminBankRepair(as(O, { reason: 'Recorded twice' }))).no)).result;
  assert.deepStrictEqual([u.undone.map((x) => x.no), u.skipped], [['P-0011'], []]);
  assert.deepStrictEqual([P(11).status, M(11).credit, M(11).calls, M(11).onHold || null], ['undone', 75, {}, null]);
  assert.deepStrictEqual(docs[`${S}/statementLines/${ONE}`].payNos, ['P-0021']);
  // The regular look after a stop does not give the undone payment's money back.
  await cs.finishStops(SID);
  assert.strictEqual(M(11).credit, 75);
  assert.deepStrictEqual(bad(), []);
});

test('bank line repair asked before the stop: approving it after still makes only what is right now', async () => {
  await pay(21, 11, 75, ['L-0009'], { paidOn: day(0), receivedAt: ago(0) });
  await adminBankRepairSuggest(as(B, { rows: [{ kind: 'undo', payNo: 'P-0011', sameAs: 'P-0021', evidence: 'same line as P-0021' }] }));
  const asked = await adminBankRepair(as(O, { reason: 'Recorded twice' }));
  await stopIt();
  const r = await fix(asked.no);
  assert.deepStrictEqual(r.result.undone.map((x) => x.no), ['P-0011']);
  assert.deepStrictEqual([P(11).status, M(11).credit, M(11).calls], ['undone', 75, {}]);
});
