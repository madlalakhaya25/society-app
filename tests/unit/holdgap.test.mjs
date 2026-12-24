// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.23.0, the owner's decision of 16 Dec 2026: a death while support was on hold, or less than 72 hours after the hold ended, is a
// hard stop (48 hours in 2.23.0, 72 since 2.24.0, the same day), counted from the day the member was put on hold. Every hold is
// kept (rules.endHold); it ends when the payment REACHED THE APP; holds the app lifted itself are void; an undone payment puts the hold back; the stop is found when the death is reported
// (Hold clash); past holds are rebuilt from the log once (holds.js, adminRebuildHolds). The member pages say when support is back.
// All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as holds from '../../supabase/functions/api/lib/holds.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminReportDeath, adminUpdateRequest, payOpenFromCredit } from '../../supabase/functions/api/lib/admincalls.js';
import { adminUndoPayment } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminRebuildHolds } from '../../supabase/functions/api/lib/adminsuper.js';
import * as holdtext from '../../web/member/holdtext.js';
import { holdText, memberHolds, holdsList, rebuildText } from '../../web/admin/holds.js';

/** A South African time ("2026-12-12 20:21") as a Date. */
const SA = (s) => new Date(s.replace(' ', 'T') + ':00+02:00');
const ON = SA('2026-12-12 20:21'), PAID = SA('2026-12-16 09:08');
const stops = (member, dod) => rules.requestReview({ member: { status: 'active', cell: '0821234567', ...member }, person: { role: 'Main member' }, dod, claimantCell: '0821234567', society: {}, now: SA('2026-12-20 10:00').getTime() });

/* ---------- the rule, with no store ---------- */

test('the gap is one number, 72 hours (the owner, 16 Dec 2026: 48 first, then 72), and the member page uses the same', () => {
  assert.strictEqual(rules.HOLD_GAP_HOURS, 72);
  assert.strictEqual(holdtext.HOLD_GAP_HOURS, rules.HOLD_GAP_HOURS);
  const src = readFileSync(new URL('../../supabase/functions/api/lib/rules.js', import.meta.url), 'utf8');
  assert.match(src, /16 Dec 2026[\s\S]{0,500}const HOLD_GAP_HOURS = 72;/, 'the constant names the decision');
});

test('endHold keeps every hold; the end is when the payment reached the app, never before the hold began', () => {
  const m = { onHold: { since: ON, callId: 'L-0003' } };
  const rec = rules.endHold(m, 'payment', PAID, 'P-0900');
  assert.strictEqual(m.onHold, undefined);
  assert.deepStrictEqual(m.holds, [{ callId: 'L-0003', since: ON, until: PAID, endedBy: 'payment', ref: 'P-0900' }]);
  assert.strictEqual(rec, m.holds[0]);
  m.onHold = { since: SA('2026-12-18 10:00'), callId: 'L-0004' };
  rules.endHold(m, 'payment', SA('2026-12-17 08:00'), 'P-0901'); // the money reached the app before the hold was put on
  assert.deepStrictEqual([m.holds.length, m.holds[1].until.getTime()], [2, SA('2026-12-18 10:00').getTime()], 'clamped to the start');
  m.onHold = { since: SA('2026-12-19 10:00'), callId: 'L-0005' };
  rules.endHold(m, 'joined-late', SA('2026-12-19 10:30'));
  assert.strictEqual(m.holds[2].void, true, 'lifted by the app: kept, void');
  assert.strictEqual(rules.endHold({}, 'payment', PAID), null, 'no hold: nothing kept');
});

test('on hold 12 Dec 20:21, payment reached the app 16 Dec 09:08: deaths 12 to 19 Dec are stopped, 11 and 20 Dec are fine', () => {
  const member = { holds: [{ callId: 'L-0003', since: ON, until: PAID, endedBy: 'payment', ref: 'P-0900' }] };
  for (const dod of ['2026-12-12', '2026-12-14', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']) {
    const r = stops(member, dod);
    assert.deepStrictEqual(r.hold, ['SUPPORT WAS ON HOLD on the date of death, or the hold ended less than 72 hours before the death (L-0003: on hold 12 Dec to 16 Dec 09:08)'], dod);
    assert.ok(r.stop.includes(r.hold[0]) && r.warn.includes(r.hold[0]), `${dod}: a hard stop`);
  }
  for (const dod of ['2026-12-11', '2026-12-20', '2026-12-21']) assert.deepStrictEqual(stops(member, dod).hold, [], dod);
  assert.deepStrictEqual(rules.holdWindow(member.holds[0]), { from: '2026-12-12', to: '2026-12-19' });
});

test('72 hours, just inside: the payment reached the app 16 Dec 00:00, so a death dated 19 Dec (72 hours later) is stopped', () => {
  // 19 Dec 00:00 is exactly 72 hours later, so the whole of 19 Dec is in the gap (a date of death has no time).
  const member = { holds: [{ callId: 'L-0003', since: ON, until: SA('2026-12-16 00:00'), endedBy: 'payment', ref: 'P-0900' }] };
  assert.strictEqual(stops(member, '2026-12-19').hold.length, 1, '19 Dec: stopped');
  assert.deepStrictEqual(stops(member, '2026-12-20').hold, [], '20 Dec: fine');
  // A death 2 days and more after the payment: under the 48 hours of 2.23.0 this passed; now it is stopped.
  assert.strictEqual(stops(member, '2026-12-18').hold.length, 1, '18 Dec: stopped (it passed with 48 hours)');
});

test('72 hours, just outside: the payment reached the app 15 Dec 23:59, so a death dated 19 Dec is more than 72 hours later and fine', () => {
  // 72 hours later is 18 Dec 23:59: the last day stopped is 18 Dec.
  const member = { holds: [{ callId: 'L-0003', since: ON, until: SA('2026-12-15 23:59'), endedBy: 'payment', ref: 'P-0900' }] };
  assert.strictEqual(stops(member, '2026-12-18').hold.length, 1, '18 Dec: stopped');
  assert.deepStrictEqual(stops(member, '2026-12-19').hold, [], '19 Dec: fine');
  assert.deepStrictEqual(rules.holdWindow(member.holds[0]), { from: '2026-12-12', to: '2026-12-18' });
});

test('the member example: on hold Saturday, the payment reached the app Monday 09:00, so deaths dated Friday or later are supported', () => {
  // Saturday 12 Dec to Monday 14 Dec 09:00; 72 hours later is Thursday 17 Dec 09:00. Support is back from Friday 18 Dec.
  const member = { holds: [{ callId: 'L-0003', since: SA('2026-12-12 10:00'), until: SA('2026-12-14 09:00'), endedBy: 'payment', ref: 'P-0900' }] };
  const weekday = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
  assert.deepStrictEqual([weekday('2026-12-12'), weekday('2026-12-14'), weekday('2026-12-17'), weekday('2026-12-18')], [6, 1, 4, 5]);
  assert.strictEqual(stops(member, '2026-12-17').hold.length, 1, 'Thursday: stopped');
  assert.deepStrictEqual(stops(member, '2026-12-18').hold, [], 'Friday: supported');
  assert.strictEqual(holdtext.backFrom(SA('2026-12-14 09:00').getTime()), '2026-12-18', 'the member page says Friday too');
  assert.strictEqual(holdtext.backFrom(SA('2026-12-14 23:59').getTime()), '2026-12-18', 'any time on Monday: from Friday');
});

test('counted from the day the member was put on hold (the owner, 16 Dec): the day before passes, the same day is stopped', () => {
  // Until 2.23.0 a hold put on by noon the next day stopped a death the day before. Now it does not, still on or ended.
  for (const since of ['2026-12-13 00:05', '2026-12-13 10:00', '2026-12-13 23:59']) {
    const now = { onHold: { since: SA(since), callId: 'L-0003' } };
    const ended = { holds: [{ callId: 'L-0003', since: SA(since), until: SA('2026-12-14 09:00'), endedBy: 'payment', ref: 'P-0901' }] };
    for (const m of [now, ended]) {
      assert.deepStrictEqual(stops(m, '2026-12-12').hold, [], `the day before, on hold ${since}: fine`);
      assert.strictEqual(stops(m, '2026-12-13').hold.length, 1, `the same day, on hold ${since}: stopped`);
    }
    assert.strictEqual(rules.holdFrom(SA(since).getTime()), '2026-12-13');
  }
});

test('a hold still on stops every later death; a void hold never stops; nothing else changes', () => {
  const r = stops({ onHold: { since: ON, callId: 'L-0003' } }, '2026-12-15');
  assert.deepStrictEqual(r.hold, ['SUPPORT WAS ON HOLD on the date of death (L-0003: on hold since 12 Dec 20:21, still on hold)']);
  assert.strictEqual(stops({ onHold: { since: ON, callId: 'L-0003' } }, '2027-01-30').hold.length, 1, 'open-ended while it is on');
  assert.deepStrictEqual(stops({ onHold: { since: ON, callId: 'L-0003' } }, '2026-12-11').hold, [], 'a death before the hold');
  const lifted = { holds: [{ callId: 'L-0003', since: ON, until: SA('2026-12-13 08:00'), endedBy: 'not-due', ref: '', void: true }] };
  assert.deepStrictEqual(stops(lifted, '2026-12-13').hold, [], 'lifted by the app: not a stop');
  assert.deepStrictEqual([stops({}, '2026-12-13').stop, stops({}, '2026-12-13').hold], [[], []]);
});

test('payFromCredit and payOpenFromCredit end the hold with how and when (credit: when applied; a payment: when it reached the app)', () => {
  const call = { id: 'L-0003', amount: 75 };
  const m = { bp: 'BP-0901', status: 'active', credit: 75, onHold: { since: ON, callId: 'L-0003' } };
  rules.payFromCredit(m, call, 75, SA('2026-12-17 11:00'));
  assert.deepStrictEqual([m.onHold, m.holds[0].endedBy, m.holds[0].until.getTime()], [undefined, 'credit', SA('2026-12-17 11:00').getTime()]);
  const m2 = { bp: 'BP-0902', status: 'active', credit: 75, onHold: { since: ON, callId: 'L-0003' } };
  payOpenFromCredit(m2, [call], { levy: 75 }, { why: 'payment', at: PAID, ref: 'P-0902' });
  assert.deepStrictEqual([m2.holds[0].endedBy, m2.holds[0].ref, m2.holds[0].until.getTime()], ['payment', 'P-0902', PAID.getTime()]);
});

test('holdBack: an undone payment puts the hold back from when it began, and its record leaves the history', () => {
  const m = { holds: [{ callId: 'L-0002', since: SA('2026-12-01 10:00'), until: SA('2026-12-02 10:00'), endedBy: 'not-due', void: true },
    { callId: 'L-0003', since: ON, until: PAID, endedBy: 'payment', ref: 'P-0900' }] };
  const back = rules.holdBack(m, ['L-0003', 'L-0002'], 'P-0900', SA('2026-12-17 09:00'));
  assert.deepStrictEqual(back.map((b) => [b.callId, b.since.getTime()]), [['L-0003', ON.getTime()]], 'a void hold is never put back');
  assert.deepStrictEqual([m.onHold.callId, m.onHold.since.getTime(), m.holds.length], ['L-0003', ON.getTime(), 1]);
  assert.strictEqual(stops(m, '2026-12-19').hold.length, 1, 'on hold again, so a later death is stopped too');
  // Already on hold for another contribution: one hold, from the earlier start, for both.
  const m2 = { onHold: { since: SA('2026-12-18 09:00'), callId: 'L-0004' }, holds: [{ callId: 'L-0003', since: ON, until: PAID, endedBy: 'payment', ref: 'P-0900' }] };
  rules.holdBack(m2, ['L-0003'], 'P-0900');
  assert.deepStrictEqual([m2.onHold.callId, m2.onHold.also, m2.onHold.since.getTime(), m2.holds], ['L-0004', ['L-0003'], ON.getTime(), undefined]);
  assert.ok(!rules.holdPaid({ ...m2, calls: { 'L-0004': 'paid' } }), 'it ends only when both are paid');
  assert.ok(rules.holdPaid({ ...m2, calls: { 'L-0004': 'paid', 'L-0003': 'paid' } }));
});

/* ---------- the rebuild, with no store ---------- */

const START = (bp, c, at) => ({ action: 'Support on hold', details: `${bp}: ${c} not paid in 5 days`, at, admin: 'System', email: '' });
test('pastHolds: from the log, ended by the payment that paid it (when it reached the app), by credit, or lifted (void)', () => {
  assert.deepStrictEqual(holds.startOf('BP-0901: L-0003 not paid in 5 days'), { bp: 'BP-0901', callId: 'L-0003' });
  assert.deepStrictEqual(holds.liftOf('BP-0901: joined after L-0003 was due, so does not owe it'), { bp: 'BP-0901', why: 'joined-late' });
  assert.deepStrictEqual(holds.liftOf('BP-0901: Payment time is now 5 days, so L-0003 is not due until 2026-12-20 10:00'), { bp: 'BP-0901', why: 'not-due' });
  const member = { bp: 'BP-0901', creditLog: [{ amount: -75, reason: 'Used for L-0005', at: SA('2026-12-17 08:00') }] };
  const starts = [{ at: SA('2026-11-20 10:00'), callId: 'L-0001' }, { at: SA('2026-11-28 10:00'), callId: 'L-0002' }, { at: ON, callId: 'L-0003' },
    { at: SA('2026-12-17 10:00'), callId: 'L-0005' }, { at: SA('2026-12-18 10:00'), callId: 'L-0006' }]; // one hold at a time, as the app puts them on
  const lifts = [{ at: SA('2026-11-28 12:00'), why: 'not-due' }];
  const payments = [
    // L-0001: confirmed a day after it reached the app, with a slip date typed earlier: the end is when it reached the app.
    { no: 'P-0801', bp: 'BP-0901', status: 'confirmed', items: ['L-0001'], applied: { paid: ['L-0001'] }, paidOn: '2026-11-18', receivedAt: SA('2026-11-21 09:00'), decidedAt: SA('2026-11-22 15:00') },
    { no: 'P-0802', bp: 'BP-0901', status: 'confirmed', items: ['L-0003'], applied: { paid: ['L-0003'] }, receivedAt: PAID, decidedAt: SA('2026-12-16 18:00') },
    { no: 'P-0803', bp: 'BP-0901', status: 'undone', items: ['L-0006'], receivedAt: SA('2026-12-18 11:00'), decidedAt: SA('2026-12-18 12:00') },
  ];
  const r = holds.pastHolds(member, starts, lifts, payments);
  assert.deepStrictEqual(r.add.map((h) => [h.callId, h.since.getTime(), h.until.getTime(), h.endedBy, h.ref, !!h.void, h.rebuilt]), [
    ['L-0001', SA('2026-11-20 10:00').getTime(), SA('2026-11-21 09:00').getTime(), 'payment', 'P-0801', false, true],
    ['L-0002', SA('2026-11-28 10:00').getTime(), SA('2026-11-28 12:00').getTime(), 'not-due', '', true, true],
    ['L-0003', ON.getTime(), PAID.getTime(), 'payment', 'P-0802', false, true],
  ]);
  // L-0005: the credit was used before the hold began, so it is not its end; L-0006: only an undone payment. Both unsure.
  assert.deepStrictEqual(r.counts, { found: 5, already: 0, current: 0, added: 3, void: 1, unsure: 2 });
  // Credit used after the start ends it, at that time.
  const cr = holds.pastHolds({ bp: 'BP-0901', creditLog: [{ amount: -75, reason: 'Used for L-0005', at: SA('2026-12-17 18:00') }] }, [starts[3]], [], []);
  assert.deepStrictEqual(cr.add.map((h) => [h.endedBy, h.until.getTime()]), [['credit', SA('2026-12-17 18:00').getTime()]]);
  // Run again on the record as saved: nothing is added twice; the current hold is left alone.
  const saved = { ...member, holds: holds.withPastHolds(member, r.add), onHold: { since: SA('2026-12-18 10:00'), callId: 'L-0006' } };
  const again = holds.pastHolds(saved, starts, lifts, payments);
  assert.deepStrictEqual([again.add, again.counts], [[], { found: 5, already: 3, current: 1, added: 0, void: 0, unsure: 1 }]);
});

/* ---------- the server, with a small in-memory store ---------- */

/** A tiny document store: get/set/update/create, where ==/in, limit, getAll and transactions (writes at the end). The server's
 * time (FieldValue.serverTimestamp()) is saved as a date, as the real store does. */
function memDb(docs) {
  const stamp = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'symbol' ? new Date() : v]));
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in docs, data: () => (path in docs ? structuredClone(docs[path]) : undefined), ref: { path } });
  const write = (path, d, merge) => { docs[path] = merge && docs[path] ? { ...docs[path], ...stamp(d) } : stamp(d); };
  const update = (path, d) => { if (!(path in docs)) throw new Error(`No document to update: ${path}`); docs[path] = { ...docs[path], ...stamp(d) }; };
  const create = (path, d) => { if (path in docs) throw new Error(`Already exists: ${path}`); docs[path] = stamp(d); };
  const query = (path, filters = [], n = Infinity) => ({
    where: (f, op, v) => query(path, [...filters, [f, op, v]], n),
    limit: (k) => query(path, filters, k),
    orderBy: () => query(path, filters, n),
    get: async () => ({ docs: Object.keys(docs).filter((p) => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1)
      .filter((p) => filters.every(([f, op, v]) => (op === 'in' ? v.includes(docs[p][f]) : docs[p][f] === v))).slice(0, n).map(snap) }),
  });
  let auto = 0;
  return {
    doc: (path) => ({ path, get: async () => snap(path), set: async (d, o) => write(path, d, o && o.merge), update: async (d) => update(path, d) }),
    collection: (path) => ({ ...query(path), add: async (d) => write(`${path}/a${++auto}`, d), doc: () => { const p = `${path}/a${++auto}`; return { path: p, set: async (d) => write(p, d) }; } }),
    getAll: async (...refs) => refs.map((r) => snap(r.path)),
    runTransaction: async (fn) => {
      const writes = [];
      const out = await fn({ get: async (r) => snap(r.path), set: (r, d, o) => writes.push(() => write(r.path, d, o && o.merge)), update: (r, d) => writes.push(() => update(r.path, d)), create: (r, d) => writes.push(() => create(r.path, d)) });
      writes.forEach((w) => w());
      return out;
    },
  };
}

const SID = 'demo', S = `societies/${SID}`;
const OWNER = 'o@test.local', A = 'a@test.local', B = 'b@test.local';
const FILE = { data: Buffer.from('\xff\xd8\xffmade-up certificate picture', 'binary').toString('base64'), type: 'image/jpeg' }; // a JPEG's first bytes (2.81.0)
/** BP-0901 was on hold for L-0003 from 12 Dec 20:21; P-0900 (R75 for L-0003) reached the app 16 Dec 09:08 and waits for a check. */
function world() {
  return {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2', supportOpen: true },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/admins/${A}`]: { email: A, name: 'Admin A', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/calls/L-0003`]: { id: 'L-0003', amount: 75, open: true, openedAt: SA('2026-12-07 15:00'), due: SA('2026-12-12 15:00') },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0901`]: { bp: 'BP-0901', name: 'Invented', surname: 'Person', cell: '0820000901', status: 'active', joinedAt: SA('2026-10-01 10:00'), credit: 0,
      regFee: { status: 'paid' }, calls: {}, onHold: { since: ON, callId: 'L-0003' },
      family: [{ id: 'f1', name: 'Pretend Relative', role: 'dependent', relationship: 'Aunt', addedAt: SA('2026-10-02 10:00'), approved: true }] },
    [`${S}/payments/P-0900`]: { no: 'P-0900', bp: 'BP-0901', amount: 75, items: ['L-0003'], paidOn: '2026-12-10', status: 'to-check', receivedAt: PAID },
  };
}
let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const member = () => docs[`${S}/members/BP-0901`];
const logs = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, d]) => d);
const requests = () => Object.entries(docs).filter(([p]) => /\/requests\/C-\d+$/.test(p)).map(([, d]) => d);
const report = (dod) => adminReportDeath(as(A, { bp: 'BP-0901', personId: 'f1', dateOfDeath: dod, claimant: 'Made Up Reporter', claimantCell: '0820000901', consent: true, file: FILE }));

test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async () => {} };
  docs = world();
  env.db = memDb(docs);
});

test('on hold, pays, reports a death from during the hold: confirming late with a backdated slip date still ends it when the payment reached the app', async () => {
  await adminDecidePayment(as(A, { no: 'P-0900', decision: 'confirmed' })); // confirmed now (after 16 Dec); the slip says 10 Dec
  assert.strictEqual(member().onHold, undefined);
  assert.deepStrictEqual(member().holds.map((h) => [h.callId, h.since.getTime(), h.until.getTime(), h.endedBy, h.ref]), [['L-0003', ON.getTime(), PAID.getTime(), 'payment', 'P-0900']]);
  assert.strictEqual(stops(member(), '2026-12-14').hold.length, 1, 'a death during the hold');
  assert.strictEqual(stops(member(), '2026-12-18').hold.length, 1, 'still stopped 2 days after the money reached the app');
  assert.strictEqual(stops(member(), '2026-12-19').hold.length, 1, 'still stopped 3 days after (72 hours end 19 Dec 09:08)');
  assert.deepStrictEqual(stops(member(), '2026-12-20').hold, [], 'the late confirmation does not make the hold longer');
  assert.deepStrictEqual(stops(member(), '2026-12-11').hold, [], 'the backdated slip does not make it start earlier or end earlier');
});

test('undoing that payment puts the hold back from 12 Dec, so the history never says it ended there', async () => {
  await adminDecidePayment(as(A, { no: 'P-0900', decision: 'confirmed' }));
  const dry = await adminUndoPayment(as(B, { no: 'P-0900', dryRun: true }));
  assert.deepStrictEqual(dry.holdsBack, ['L-0003'], 'the undo question can say the hold comes back');
  const asked = await adminUndoPayment(as(B, { no: 'P-0900', reason: 'Not in the bank' }));
  assert.ok(asked.waiting, 'undoing a confirmed payment needs a second admin (2.31.0)');
  await adminFixDecide(as(A, { no: asked.no, decision: 'confirmed' }));
  assert.deepStrictEqual([member().onHold.callId, member().onHold.since.getTime(), member().holds], ['L-0003', ON.getTime(), undefined]);
  assert.ok(logs().some((l) => l.action === 'Support on hold again' && l.details === 'BP-0901: L-0003 owed again after P-0900 was undone; on hold since 12 Dec 20:21'));
});

test('caught at reporting: the request carries the Hold clash at once, admins only; the member sees the usual Received', async () => {
  await adminDecidePayment(as(A, { no: 'P-0900', decision: 'confirmed' }));
  const r = await report('2026-12-14');
  const x = requests().find((q) => q.no === r.requestNo);
  assert.deepStrictEqual(x.holdClash.lines, ['SUPPORT WAS ON HOLD on the date of death, or the hold ended less than 72 hours before the death (L-0003: on hold 12 Dec to 16 Dec 09:08)']);
  assert.strictEqual(x.status, 'pending');
  assert.deepStrictEqual(x.holds.map((h) => [h.callId, h.until.getTime()]), [['L-0003', PAID.getTime()]], 'the holds for the card');
  assert.ok(logs().some((l) => l.action === 'Hold clash at reporting' && l.admin === 'System (hold check)' && l.details.startsWith(`${r.requestNo} BP-0901 Pretend Relative (died 2026-12-14): SUPPORT WAS ON HOLD`)));
  // What the member can see of it: nothing new.
  const view = rules.memberRequestView(x, null);
  assert.doesNotMatch(JSON.stringify(view), /hold|clash/i);
  assert.strictEqual(rules.requestStatusText(x.status, x), 'Received. Our admins are checking it and will phone you.');
  // The server still refuses it at approval, whatever the card says.
  await assert.rejects(adminUpdateRequest(as(B, { no: r.requestNo, status: 'approved', phoned: true })), /cannot be approved: SUPPORT WAS ON HOLD/);
});

test('a death the day before the hold began is received with no Hold clash, even while the hold is on', async () => {
  const r = await report('2026-12-11');
  assert.strictEqual(requests().find((q) => q.no === r.requestNo).holdClash, undefined);
  assert.ok(!logs().some((l) => l.action === 'Hold clash at reporting'));
  const same = await report('2026-12-12').catch((e) => e); // the same person: refused as already reported; another check is above
  assert.match(String(same.message || ''), /already received/);
});

test('adminRebuildHolds: super admins only; the dry run counts; saving adds the past holds once and marks an open request', async () => {
  // Before 2.23.0: the hold was deleted when P-0900 was confirmed. Only the log, the payment and an open request show it.
  delete docs[`${S}/members/BP-0901`].onHold;
  docs[`${S}/members/BP-0901`].calls = { 'L-0003': 'paid' };
  Object.assign(docs[`${S}/payments/P-0900`], { status: 'confirmed', applied: { paid: ['L-0003'], credit: 0 }, decidedAt: SA('2026-12-16 18:00') });
  docs[`${S}/log/x1`] = START('BP-0901', 'L-0003', ON);
  docs[`${S}/requests/C-0050`] = { no: 'C-0050', bp: 'BP-0901', personId: 'f1', person: 'Pretend Relative', dateOfDeath: '2026-12-15', status: 'pending', receivedAt: SA('2026-12-16 10:00') };
  docs[`${S}/requests/C-0040`] = { no: 'C-0040', bp: 'BP-0901', personId: 'main', person: 'Invented Person', dateOfDeath: '2026-12-13', status: 'paid', approvedAt: SA('2026-12-14 10:00'), callId: 'L-0004' };
  await assert.rejects(adminRebuildHolds(as(A, { dryRun: true })), /Only a super admin/);
  const before = structuredClone(docs);
  const dry = await adminRebuildHolds(as(OWNER, { dryRun: true }));
  assert.deepStrictEqual(dry, { ok: true, dryRun: true, members: 1, found: 1, already: 0, current: 0, added: 1, void: 0, unsure: 0, flagged: 1, cleared: 0, approvedClash: 1 });
  assert.deepStrictEqual(docs, before, 'a dry run saves nothing');
  const done = await adminRebuildHolds(as(OWNER, {}));
  assert.deepStrictEqual([done.added, done.flagged, done.dryRun], [1, 1, false]);
  assert.deepStrictEqual(member().holds.map((h) => [h.callId, h.since.getTime(), h.until.getTime(), h.ref, h.rebuilt]), [['L-0003', ON.getTime(), PAID.getTime(), 'P-0900', true]]);
  assert.match(docs[`${S}/requests/C-0050`].holdClash.lines[0], /L-0003: on hold 12 Dec to 16 Dec 09:08/);
  assert.strictEqual(docs[`${S}/requests/C-0040`].holdClash, undefined, 'a paid request is never changed');
  assert.ok(logs().some((l) => l.action === 'Past holds rebuilt' && /^1 past holds added for 1 members/.test(l.details)));
  assert.ok(logs().some((l) => l.action === 'Hold clash found by the rebuild' && l.details.startsWith('C-0050 BP-0901')));
  const again = await adminRebuildHolds(as(OWNER, {}));
  assert.deepStrictEqual([again.added, again.already, again.flagged, member().holds.length], [0, 1, 0, 1], 'run twice: nothing added twice');
});

/* ---------- what members and admins read ---------- */

test('member page: unpaid, paid and waiting for a check (back from the day after the 72 hours), and the gap after it ended', () => {
  const ms = (v) => (v instanceof Date ? v.getTime() : Date.parse(v) || 0);
  assert.strictEqual(holdtext.backFrom(PAID.getTime()), '2026-12-20');
  assert.strictEqual(holdtext.backFrom(SA('2026-12-16 23:59').getTime()), '2026-12-20', 'any time on the day: from the fourth day');
  assert.strictEqual(holdtext.backFrom(PAID.getTime()), new Date(Date.parse(rules.holdWindow({ since: ON, until: PAID }).to + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10), 'the day after the server\'s window');
  const me = { onHold: { since: ON, callId: 'L-0003' } };
  assert.deepStrictEqual(holdtext.holdState(me, [], ms), { kind: 'unpaid' });
  assert.deepStrictEqual(holdtext.holdState(me, [{ status: 'to-check', items: ['L-0003'], receivedAt: PAID }], ms), { kind: 'sent', from: '2026-12-20' });
  assert.deepStrictEqual(holdtext.holdState(me, [{ status: 'to-check', items: ['ADV1'], receivedAt: PAID }], ms), { kind: 'unpaid' }, 'money for something else');
  const ended = { holds: [{ callId: 'L-0003', since: ON, until: PAID, endedBy: 'payment' }] };
  assert.deepStrictEqual(holdtext.holdState(ended, [], ms, SA('2026-12-19 22:00').getTime()), { kind: 'gap', from: '2026-12-20' });
  assert.strictEqual(holdtext.holdState(ended, [], ms, SA('2026-12-20 00:10').getTime()), null, 'support is back');
  assert.strictEqual(holdtext.holdState({ holds: [{ ...ended.holds[0], void: true }] }, [], ms, SA('2026-12-17 10:00').getTime()), null, 'lifted by the app: nothing to say');
  // The words: the old "when an admin confirms" sentence is gone from the member site, and no word members must not see.
  const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /switches back on when an admin confirms/);
  for (const l of ['zu', 'xh', 'st', 'tn']) assert.doesNotMatch(readFileSync(new URL(`../../web/member/lang/${l}.js`, import.meta.url), 'utf8'), /It switches back on when an admin confirms/);
  const said = [...app.matchAll(/t\('((?:[^'\\]|\\.)*72-hour gap(?:[^'\\]|\\.)*)'/g)].map((m) => m[1]);
  assert.strictEqual(said.length, 4, '2.77.0: and "The 72-hour gap", a step of the way back on Home');
  assert.ok(said.some((s) => s.includes('if your payment reaches us on a Monday, support is back from Friday.')), 'the weekday example fits 72 hours');
  assert.doesNotMatch(app, /48-hour gap|back from Thursday/, 'no 48-hour line left');
  // The translations: 72 and Friday, in the weekday names the files already use (2.24.0).
  const friday = { zu: 'ngoLwesihlanu', xh: 'ngoLwesihlanu', st: 'Labohlano', tn: 'Labotlhano' };
  for (const [l, day] of Object.entries(friday)) {
    const src = readFileSync(new URL(`../../web/member/lang/${l}.js`, import.meta.url), 'utf8');
    const line = src.split('\n').find((x) => x.includes('if your payment reaches us on a Monday'));
    assert.ok(line && line.includes('72') && line.endsWith(`${day}.",`) && !/48|Lwesine|Labone/.test(line), `${l}: 72 hours, back from Friday`);
    assert.doesNotMatch(src, /48-hour gap/, `${l}: no 48-hour key left`);
  }
  for (const s of said) assert.doesNotMatch(s, /\b(claim|payout|cover|covered|insurance|premium|policy|guaranteed)\b/i);
  assert.match(readFileSync(new URL('../../web/member/sw.js', import.meta.url), 'utf8'), /'holdtext\.js'/);
});

test('admin pages: each hold in words, the current one last, and the rebuild counts', () => {
  const now = SA('2026-12-20 10:00').getTime();
  assert.strictEqual(holdText({ callId: 'L-0003', since: ON, until: PAID }, now), 'On hold 12 Dec to 16 Dec 09:08 for L-0003');
  assert.strictEqual(holdText({ callId: 'L-0002', since: SA('2026-11-28 10:00'), until: SA('2026-11-28 12:00'), void: true }, now), 'On hold 28 Nov to 28 Nov 12:00 for L-0002 (lifted by the app)');
  assert.strictEqual(holdText({ callId: 'L-0004', also: ['L-0003'], since: { $date: '2026-12-18T07:00:00.000Z' }, now: true }, now), 'On hold since 18 Dec 09:00 for L-0004, L-0003 (still on hold)');
  const list = memberHolds({ onHold: { since: SA('2026-12-18 09:00'), callId: 'L-0004' }, holds: [{ callId: 'L-0003', since: ON, until: PAID }] });
  assert.deepStrictEqual(list.map((h) => h.callId), ['L-0003', 'L-0004']);
  const html = holdsList(list, (s) => s, 8, now);
  assert.ok(html.indexOf('L-0004') < html.indexOf('L-0003'), 'newest first');
  assert.deepStrictEqual(rebuildText({ dryRun: true, found: 230, already: 0, current: 12, added: 210, members: 150, void: 30, unsure: 8, flagged: 1, cleared: 0, approvedClash: 0 }), [
    '230 holds in the activity log: 0 already kept, 12 still on hold.',
    'To add: 210 past holds for 150 members (30 lifted by the app, which never stop a death).',
    '8 with no end found: not added. Check those members by hand.',
    'Open support requests: 1 would get a "Hold clash".',
    'Nothing was saved. Save to add them.',
  ]);
  assert.match(readFileSync(new URL('../../web/admin/sw.js', import.meta.url), 'utf8'), /'holds\.js'/);
});
