// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.117.0, "Match it to its bank line": other money in an admin recorded by hand (M-…) and the bank line it came from, one thing shown on both
// sides of Bank and app (othermatch.js, adminothermatch.js). A full admin asks, a different one approves; no money moves; the match can be taken
// off. The app's own actions on the small in-memory store. Every name, number and amount is invented (cases/build.mjs).
import test from 'node:test';
import assert from 'node:assert';
import { as, bank, eft, kase, member, pay, S, ST, store } from './cases/build.mjs';
import '../../supabase/functions/api/lib/app.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import { otherStop } from '../../supabase/functions/api/lib/othermatch.js';
import { adminHandJoin, adminHandJoinList } from '../../supabase/functions/api/lib/adminhandjoin.js';
import { adminUntieHand, bankFacts, freeIn } from '../../supabase/functions/api/lib/adminbanktools.js';
import { adminBankGap, adminTieAsk, freeLines, tieFacts } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminOtherUndo } from '../../supabase/functions/api/lib/adminotherundo.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { lineBusy } from '../../supabase/functions/api/lib/bankfix.js';
import { lineWhy } from '../../supabase/functions/api/lib/joinfees.js';
import { statementGap } from '../../supabase/functions/api/lib/nightcheck.js';
import { ROBOT_ACTIONS, ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { rowFixButtons } from '../../web/admin/bankfix.js';
import { fixTitle } from '../../web/admin/aprows.js';

const NO = 'M-9001', ENTRY = `oth-${NO}`, A = 'BP-9001', PLAIN = 'PAYMENT RECEIVED INVENTED';
const err = (p) => p.then(() => '', (e) => String(e.message || e));
/** R65 in, recorded by hand on 10 Nov, and bank lines [day, words, amount]. o: more on the record. */
function world(lines = [['2026-11-11', eft(A), 65]], o = {}, more = {}) {
  const other = { no: NO, dir: 'in', amount: 65, day: '2026-11-10', reason: 'invented money', status: 'confirmed', recordedBy: 'Admin one', ...o }, b = bank(lines);
  const docs = store(kase({ ...b, members: [member(A), member('BP-9002')], others: [other], extra: [{ ...ledger.otherEntry(other, { by: 'Admin one', byEmail: 'one@test.local', at: new Date('2026-11-10T08:00:00Z') }) }], ...more }));
  return { docs, keys: b.lines.map((l) => l.key), line: (i = 0) => docs[`${S}/bankLines/${b.lines[i].key}`] };
}
const gap = async (who = 'one') => (await adminBankGap(as(who, { id: ST }))).gap, sides = (g) => [g.sides.bankMore, g.sides.appMore], rows = (g, id) => (g.groups.find((x) => x.id === id) || { rows: [] }).rows;
const ask = (key, who = 'one', more = {}) => adminHandJoin(as(who, { key, entry: ENTRY, reason: 'The slip shows this bank line', ...more })), yes = (no, who = 'two') => adminFixDecide(as(who, { no, decision: 'confirmed' }));
const list = async () => (await adminHandJoinList(as('one', { entry: ENTRY }))).rows;
/** What must never move: the ledger, the other money, payments and members. */
const money = (docs) => JSON.stringify(Object.entries(docs).filter(([p]) => /\/(ledger|others|payments|members|deposits|statementLines)\//.test(p)).sort());
/** The nightly check's own gap, from the same records. */
const night = (docs) => { const all = (c) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${c}/`)).map(([p, d]) => ({ id: p.split('/').pop(), key: p.split('/').pop(), ...d }));
  const g = statementGap({ bankStatements: all('bankStatements'), bankLines: all('bankLines'), ledger: all('ledger'), others: all('others'), members: all('members'), statementLines: all('statementLines') }, docs[`${S}/bankStatements/${ST}`]); return sides(g); };

test('R65 on both sides; matched by two admins, on neither; no money moves; taken off again, as before', async () => {
  const { docs, keys: [key], line } = world(), was = money(docs), before = await gap();
  assert.deepStrictEqual([sides(before), night(docs)], [[6500, 6500], [6500, 6500]]);
  assert.deepStrictEqual([rows(before, 'unrecorded').length, rows(before, 'notSeen').map((x) => x.handJoin)], [1, [{ entry: ENTRY, other: true }]]);
  assert.deepStrictEqual((await list()).map((r) => [r.key, r.no, r.ok, r.note]), [[key, NO, true, 'The line names BP-9001: it may be their payment']]);
  const f = await ask(key);
  assert.deepStrictEqual([f.waiting, line().handTie, money(docs)], [true, undefined, was], 'asking changes nothing');
  const x = docs[`${S}/fixes/${f.no}`];
  assert.match(x.summary, /^Match other money in M-9001 \(2026-11-10, R65\) to bank line L\w{6} \(2026-11-11, R65\)\. The line names BP-9001: it may be their payment\. No money moves$/);
  assert.strictEqual(fixTitle(x), 'Match other money to its bank line');
  assert.match(await err(yes(f.no, 'one')), /You asked for this yourself/);
  await yes(f.no);
  assert.deepStrictEqual([line().handTie.entry, line().handTie.fix, line().handTie.bp, docs[`${S}/private/handTies`].ties[ENTRY].key], [ENTRY, f.no, '', key]);
  const after = await gap();
  assert.deepStrictEqual([sides(after), night(docs), after.apart, money(docs)], [[0, 0], [0, 0], before.apart, was]);
  assert.doesNotMatch(JSON.stringify(Object.entries(docs).filter(([p]) => p.includes('/log/')).map(([, d]) => d.details)), /INVENTED/, "never the line's words in the log");
  // Approved twice does nothing, and it is not asked again.
  const once = structuredClone(docs);
  assert.match(await err(yes(f.no, 'three')), /./);
  assert.deepStrictEqual(docs, once);
  assert.match(await err(ask(key)), /M-9001 is matched to bank line L\w{6} already/);
  // Not undone while it is matched: the match is taken off first, by a super admin and another admin.
  assert.strictEqual((await adminOtherUndo(as('one', { no: NO, dry: true }))).matched, key);
  assert.match(await err(adminOtherUndo(as('one', { no: NO, reason: 'recorded twice' }))), /M-9001 is matched to its bank line\. A super admin takes the match off first/);
  const u = await adminUntieHand(as('super', { key, reason: 'It was other money' }));
  assert.match(docs[`${S}/fixes/${u.no}`].summary, /from other money in M-9001, R65 on 2026-11-10 \(F-\d+\)\. No money moves/);
  await yes(u.no);
  assert.deepStrictEqual([line().handTie, docs[`${S}/private/handTies`].ties, sides(await gap()), money(docs)], [null, {}, [6500, 6500], was]);
  assert.strictEqual((await adminOtherUndo(as('one', { no: NO, dry: true }))).matched, undefined);
});

test('a matched line is used, wherever the app asks whether a line is free', async () => {
  const { docs, keys: [key], line } = world(undefined, {}, { payments: [pay(9001, A, 65, '2026-11-11', { items: ['REG'] })] });
  const free = async () => [freeIn(await bankFacts('demo')).length, freeLines(await tieFacts('demo')).length];
  assert.deepStrictEqual(await free(), [1, 1]);
  await yes((await ask(key)).no);
  assert.deepStrictEqual(await free(), [0, 0]);
  assert.match(lineBusy({ line: line() }), /matched to other money in M-9001, so it is already counted/);
  assert.match(await err(adminTieAsk(as('one', { ties: [{ keys: [key], payNos: ['P-9001'] }], reason: 'invented tie' }))), /./);
  assert.strictEqual(docs[`${S}/statementLines/${key}`], undefined);
  assert.strictEqual(lineWhy({ ...line() }, { fee: 65, taken: 'is tied to money added by hand' }), 'is tied to money added by hand');
});

test('which lines: the amount to the cent, 3 days or less either side, and free', async () => {
  const days = [['2026-11-06', PLAIN, 65], ['2026-11-07', PLAIN, 65], ['2026-11-13', PLAIN, 65], ['2026-11-14', PLAIN, 65], ['2026-11-10', PLAIN, 65.5], ['2026-11-10', PLAIN, 64.99]];
  const { keys } = world(days);
  assert.deepStrictEqual((await list()).map((r) => r.key).sort(), [keys[1], keys[2]].sort());
  assert.match(await err(ask(keys[0])), /more than 3 days apart/); assert.match(await err(ask(keys[3])), /more than 3 days apart/);
  assert.match(await err(ask(keys[4])), /not the same amount/); assert.match(await err(ask(keys[5])), /not the same amount/);
  const f = await ask(keys[1]); assert.match(f.note, /second admin/);
  const change = {
    'tied to a payment': [(d, k) => { d[`${S}/statementLines/${k}`] = { key: k, payNos: ['P-9009'] }; }, /tied to P-9009/],
    'a note': [(d, k) => { d[`${S}/statementLines/${k}`] = { key: k, payNos: [], note: 'x' }; }, /dealt with/],
    parked: [(d, k) => { d[`${S}/bankLines/${k}`].park = { note: 'asked' }; }, /parked/],
    'hand-tied': [(d, k) => { d[`${S}/bankLines/${k}`].handTie = { entry: 'crd-BP-9001-1762000000000' }; }, /tied to other money already/],
    suggested: [(d, k) => { d[`${S}/bankLines/${k}`].suggest = { payNos: ['P-9009'] }; }, /suggested for P-9009/],
    'moved off': [(d, k) => { d[`${S}/bankLines/${k}`].movedOff = { payNo: 'P-9009' }; }, /moved off/],
    'in a deposit': [(d, k) => { d[`${S}/deposits/dep1`] = { id: 'dep1', lineKey: k, date: '2026-11-11', amount: 65, status: 'assigned', payNo: 'P-9009' }; }, /recorded as a deposit/],
    'a deposit typed by hand': [(d) => { d[`${S}/deposits/dep1`] = { id: 'dep1', date: '2026-11-11', amount: 65, status: 'open' }; }, /deposit/],
    "Claude's proposal": [(d, k) => { d[`${S}/private/proposalsOpen`] = { open: { 'Q-9001': { kind: 'tieHandMoney', slots: [`line:${k}`] } } }; }, /waits already \(Q-9001\)/],
    'another fix': [(d, k) => { d[`${S}/fixes/F-9001`] = { no: 'F-9001', kind: 'tieLines', status: 'to-check', data: { ties: [{ keys: [k], payNos: ['P-9009'] }] } }; }, /waits already \(F-9001\)/],
    'an undo that waits': [(d) => { d[`${S}/fixes/F-9001`] = { no: 'F-9001', kind: 'undoOther', status: 'to-check', data: { no: NO } }; }, /waits already \(F-9001\)/],
    'a booking': [(d, k) => { d[`${S}/outBookings/in-1`] = { id: 'in-1', kind: 'moneyIn', status: 'open', items: [{ key: k, part: 'in' }] }; }, /a booking in Money out/],
  };
  for (const [says, [make, why]] of Object.entries(change)) {
    const w = world(); make(w.docs, w.keys[0]); assert.match(await err(ask(w.keys[0])), why, says);
    // And when it happens between the ask and the approval, nothing is made.
    const x = world(), r = await ask(x.keys[0]); make(x.docs, x.keys[0]); const tie = structuredClone(x.line().handTie);
    assert.match(await err(yes(r.no)), why, `${says}, at the approval`);
    assert.deepStrictEqual([x.line().handTie, x.docs[`${S}/fixes/${r.no}`].status], [tie, 'to-check'], says);
  }
});

test('which money: never money out, an undone or waiting entry, one paired as a correction, corrected, put back or booked from its line', async () => {
  const cases = [[{ dir: 'out' }, /is money out/], [{ status: 'undone' }, /is undone/], [{ status: 'to-check' }, /not confirmed/], [{ corrects: { payNos: ['P-9009'], prop: 'Q-9001' } }, /paired with what it corrects/],
    [{ fixes: [{ n: 1 }] }, /was corrected/], [{ reversedBy: 'M-9002' }, /put back/], [{ line: 'L00000000000000aa' }, /booked from its bank line/]];
  for (const [o, why] of cases) {
    const { keys: [key] } = world(undefined, o);
    assert.match(await err(ask(key)), why); assert.match(await err(list()), why);
    assert.strictEqual((await gap()).groups.flatMap((g) => g.rows).some((x) => x.handJoin), false);
  }
  assert.match(otherStop({ no: NO, dir: 'in', status: 'confirmed', amount: 65 }, null), /ledger entry of M-9001 is missing/);
  const w = world(), r = await ask(w.keys[0]); w.docs[`${S}/others/${NO}`].status = 'undone';
  assert.match(await err(yes(r.no)), /is undone/); assert.strictEqual(w.line().handTie, undefined, 'undone in between');
});

test('who: any full admin asks, never Claude, never one whose own membership the line names; a closed month is not touched', async () => {
  const robot = { auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } } };
  let w = world(); const key = w.keys[0];
  assert.match(await err(adminHandJoin({ ...robot, data: { sid: 'demo', key, entry: ENTRY, reason: 'same amount' } })), /robot|cannot|Only/i);
  assert.ok(!ROBOT_ACTIONS.has('adminHandJoin') && !ROBOT_ACTIONS.has('adminHandJoinList') && !ROBOT_ACTIONS.has('adminUntieHand'));
  assert.strictEqual((await adminBankGap({ ...robot, data: { sid: 'demo', id: ST } })).gap.groups.flatMap((g) => g.rows).some((x) => x.handJoin), false);
  w.docs[`${S}/admins/one@test.local`].bp = A; assert.match(await err(ask(key)), /own membership/);
  const r = await ask(key, 'two'); assert.match(await err(yes(r.no, 'one')), /own membership/);
  // While "Super admin confirms alone" is on, as for every such fix.
  w = world(); w.docs[S].superAlone = { on: true }; w.docs[`${S}/admins/super@test.local`].notMember = true;
  const alone = await ask(key, 'super'); await yes(alone.no, 'super'); assert.deepStrictEqual([w.line().handTie.entry, !!w.docs[`${S}/fixes/${alone.no}`].alone], [ENTRY, true]);
  // The month of the line, or of the entry alone, is closed: not asked, and not made when it was closed since.
  for (const lock of [{ keys: [key], nos: [] }, { keys: [], nos: [NO] }]) {
    const shut = (d) => { d[`${S}/stats/closedMonths`] = { list: [{ id: ST, lock: `x${lock.nos.length}` }] }; d[`${S}/monthLocks/x${lock.nos.length}`] = { id: ST, from: '2026-11-01', to: '2026-11-30', deps: [], sums: [], dated: [], waits: [], ...lock }; };
    w = world(); shut(w.docs); assert.match(await err(ask(key)), /closed/i); assert.deepStrictEqual((await list()).map((x) => [x.ok, x.why]), [[false, 'its month is closed']]);
    w = world(); const f = await ask(key); shut(w.docs); assert.match(await err(yes(f.no)), /closed/i); assert.strictEqual(w.line().handTie, undefined);
  }
});

test('the page: the button for any full admin on that row only', () => {
  const b = (gid, x, me) => rowFixButtons(gid, { keys: [], refs: [NO], ...x }, 0, me).join('');
  assert.match(b('notSeen', { handJoin: { entry: ENTRY, other: true } }, { super: false }), /data-bgjoin="oth-M-9001">Match it to its bank line</);
  assert.doesNotMatch(b('notSeen', {}, { super: true }), /data-bgjoin/);
  assert.strictEqual(fixTitle({ kind: 'joinHand', summary: "Join bank line L000000 to BP-9001's R75" }), 'Join to money added by hand');
});
