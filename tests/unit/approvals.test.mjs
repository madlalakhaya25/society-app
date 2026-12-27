// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.87.0, "One approvals inbox": the rules on their own (approvals.js, pure), then the inbox on the small in-memory store with the
// server's own code: everything Claude left for a person in one list, grouped with counts; opening (expanding) a row shows its slip and
// bank line and is kept; several accepted, confirmed or turned down in one tap, each checked by its own route; members and Claude never
// use it; and "Ask Claude to fix this", which Claude reads and answers with a proposal or why it cannot. Every name, number and amount
// is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as AP from '../../supabase/functions/api/lib/approvals.js';
import { adminApprovals, adminApprovalOpen, adminApprovalsDecide, adminClaudeAsk, adminClaudeAsks } from '../../supabase/functions/api/lib/adminapprovals.js';
import { adminProposalAdd } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_ACTIONS, ROBOT_EMAIL, robotMay } from '../../supabase/functions/api/lib/robot.js';
import { canRead } from '../../supabase/functions/api/lib/reads.js';
import { ACTION_NAMES } from '../../supabase/functions/api/lib/app.js';
import { PROOF } from './evidence.mjs';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const KEY = 'L0123456789abcdef', KEY2 = 'L00000000000000aa', KEY3 = 'L00000000000000bb', KEY4 = 'L00000000000000cc';
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' } }, data: { sid: SID, ...data } });
const member = (data) => ({ auth: { uid: 'm1', token: { member: true, bp: 'BP-0001', sid: SID } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
const REASON = 'bank line 3 Dec R75 and slip read R75 agree; P-0101 captured as R150';
let docs;
const pay = (no) => docs[`${S}/payments/${no}`];
const logs = (action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
const conf = (no, bp, extra = {}) => ({ no, bp, amount: 75, items: ['L-0001'], paidOn: '2026-12-03', status: 'confirmed', decidedBy: 'Admin a', receivedAt: t('2026-12-03T08:00:00Z'), ...extra });

/**
 * BP-0001: P-0101 R150 where the bank shows R75 (Claude proposes R75), recorded by Admin rec, with a slip. BP-0042: P-0201 and its copy
 * P-0202 (Claude suggests undoing it). BP-0050: P-0301 R50 where the bank line shows R75 (Claude suggests a top-up). A free bank line
 * Claude suggests tying to P-0401, and one of Claude's flags. Owner is the super admin Claude works for.
 */
function world() {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true, bp: 'BP-0009' }),
    [`${S}/admins/a@test.local`]: adm('a'), [`${S}/admins/b@test.local`]: adm('b'), [`${S}/admins/rec@test.local`]: adm('rec'),
    [`${S}/admins/c@test.local`]: adm('c', { bp: 'BP-0042' }), [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/private/proposals`]: { on: true },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, openedAt: t('2026-11-20') },
    [`${S}/calls/L-0002`]: { id: 'L-0002', open: true, amount: 75, openedAt: t('2026-12-10') },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' }, credit: 75, creditLog: [], calls: { 'L-0001': 'paid' } },
    [`${S}/members/BP-0042`]: { bp: 'BP-0042', name: 'Also', surname: 'Invented', status: 'active', credit: 0, calls: { 'L-0001': 'paid', 'L-0002': 'credit' } },
    [`${S}/members/BP-0050`]: { bp: 'BP-0050', name: 'Third', surname: 'Pretend', status: 'active', credit: 0, calls: {} },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed', items: ['L-0001', 'ADV1'], paidOn: '2026-12-03', source: 'statement', recordedBy: 'rec@test.local', file: `${S}/payments/P-0101/slip.jpg`, proofRead: { amounts: [75] },
      decidedBy: 'Admin a', decidedByEmail: 'a@test.local', decidedAt: t('2026-12-04'), applied: { paid: ['L-0001'], credit: 75, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 } } },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 150, cents: true, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 }, day: '2026-12-03', ref: 'P-0101', bp: 'BP-0001' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-03', desc: 'INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1075 },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: '2026-12-03', amount: 75, payNos: ['P-0101'], how: 'admins' },
    [`${S}/payments/P-0201`]: conf('P-0201', 'BP-0042', { applied: { paid: ['L-0001'], credit: 0 }, recordedBy: 'rec@test.local' }),
    [`${S}/payments/P-0202`]: conf('P-0202', 'BP-0042', { items: ['ADV1'], applied: { paid: [], credit: 75 }, recordedBy: 'rec@test.local', file: `${S}/payments/P-0202/slip.jpg`,
      robotUndo: { copyOf: 'P-0201', line: { date: '2026-12-03', amount: 75, bal: 900 }, reason: 'Same bank line as P-0201 (3 Dec R75)', by: 'Claude for Admin owner', byEmail: 'owner@test.local', robot: true, at: t('2026-12-05') } }),
    [`${S}/ledger/pay-P-0201`]: { id: 'pay-P-0201', dir: 'in', kind: 'payment', amount: 75, parts: { contrib: 75 }, ref: 'P-0201' },
    [`${S}/ledger/pay-P-0202`]: { id: 'pay-P-0202', dir: 'in', kind: 'payment', amount: 75, parts: { contrib: 75 }, ref: 'P-0202' },
    [`${S}/payments/P-0301`]: conf('P-0301', 'BP-0050', { amount: 50, recordedBy: 'rec@test.local',
      topUpSuggest: { total: 75, diff: 25, basis: 'line', key: '', why: 'its bank line shows R75', by: 'Claude for Admin owner', byEmail: 'owner@test.local', at: t('2026-12-06') } }),
    [`${S}/bankLines/${KEY4}`]: { key: KEY4, d: '2026-12-03', desc: 'A THIRD INVENTED LINE', in: 75, out: 0, fee: 0, bal: 975 },
    [`${S}/statementLines/${KEY4}`]: { key: KEY4, d: '2026-12-03', amount: 75, payNos: ['P-0301'], how: 'admins' },
    [`${S}/payments/P-0401`]: conf('P-0401', 'BP-0050', { recordedBy: 'rec@test.local' }),
    [`${S}/bankLines/${KEY2}`]: { key: KEY2, d: '2026-12-08', desc: 'ANOTHER INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1150,
      suggest: { keys: [KEY2], payNos: ['P-0401'], by: 'Claude for Admin owner', why: 'same day and amount as P-0401', at: t('2026-12-09') } },
    [`${S}/bankLines/${KEY3}`]: { key: KEY3, d: '2026-12-09', desc: 'A LINE FROM THE MONEY CHECK', in: 75, out: 0, fee: 0, bal: 1225,
      suggest: { keys: [KEY3], payNos: ['P-0401'], by: 'The money check', why: 'one match', from: 'check', at: t('2026-12-09') } },
    [`${S}/claudeFlags/F-0001`]: { id: 'F-0001', kind: 'paid', why: 'unmatched', key: `paid:BP-0050:${KEY3}`, bp: 'BP-0050', bps: ['BP-0050'], target: { bp: 'BP-0050', lineKey: KEY3 },
      reason: 'bank line 9 Dec R75 matches no payment', status: 'open', createdAt: t('2026-12-10'), by: 'Claude for Admin owner', robot: true },
  };
  env.db = memDb(docs);
  env.files = { signedUrl: async (p) => `https://files.invalid/${encodeURIComponent(p)}`, upload: async () => {} };
}
const propose = (extra = {}) => adminProposalAdd(robot({ kind: 'setAmount', evidence: PROOF, payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason: REASON, ...extra }));
const rowsOf = async (who) => (await adminApprovals(as(who, {})));
const row = (r, key) => r.rows.find((x) => x.key === key);

/* ---------------- the rules, one by one (pure) ---------------- */

test('the limits: at most 10 that change money in one Confirm, 25 that change records or notes; 25 accepted or turned down', () => {
  assert.deepStrictEqual([AP.MONEY_MAX, AP.RECORDS_MAX, AP.STEP_MAX], [10, 25, 25]);
  const money = (n) => Array.from({ length: n }, (_, i) => ({ key: `undo:P-${String(1000 + i)}`, group: 'undo' }));
  const records = (n) => Array.from({ length: n }, (_, i) => ({ key: `fix:F-${String(1000 + i)}`, group: 'fix', fixKind: 'tieLines' }));
  assert.strictEqual(AP.bulkBlock('confirm', money(10)), '');
  assert.match(AP.bulkBlock('confirm', money(11)), /At most 10 that change money in one tap \(11 ticked\)/);
  assert.strictEqual(AP.bulkBlock('confirm', records(25)), '');
  assert.match(AP.bulkBlock('confirm', records(26)), /At most 25 in one tap \(26 ticked\)/);
  assert.strictEqual(AP.bulkBlock('confirm', [...money(10), ...records(15)]), '', 'ten that change money and fifteen that change records');
  assert.match(AP.bulkBlock('confirm', [...money(10), ...records(16)]), /At most 25/);
  assert.strictEqual(AP.bulkBlock('accept', money(25)), '');
  assert.match(AP.bulkBlock('accept', money(26)), /At most 25 at a time/);
  assert.match(AP.bulkBlock('reject', records(26)), /At most 25 at a time/);
  assert.match(AP.bulkBlock('confirm', []), /Tick at least one/);
  assert.match(AP.bulkBlock('confirm', [...money(1), ...money(1)]), /ticked twice/);
  assert.match(AP.bulkBlock('approve', money(1)), /Choose Accept, Confirm, Turn down or Take back my accept/);
  // A proposal's kind says what it changes; an unknown kind counts as money.
  assert.strictEqual(AP.changesOf({ group: 'prop', kind: 'setAmount' }), 'money');
  assert.strictEqual(AP.changesOf({ group: 'prop', kind: 'removeCopy' }), 'records');
  assert.strictEqual(AP.changesOf({ group: 'prop', kind: 'notAKind' }), 'money');
  assert.strictEqual(AP.changesOf({ group: 'fix', fixKind: 'bankRepair' }), 'money');
  assert.strictEqual(AP.changesOf({ group: 'flag' }), 'notes');
});

test('the groups and their counts: proposals by kind first, in a fixed order, and what waits for this admin', () => {
  const rows = [
    { key: 'flag:F-0001', group: 'flag', next: 'dismiss' },
    { key: 'prop:Q-0002', group: 'prop', kind: 'setAmount', next: 'confirm', mayConfirm: 'You accepted Q-0002.' },
    { key: 'prop:Q-0001', group: 'prop', kind: 'setAmount', next: 'accept', mayAccept: 'yes' },
    { key: 'undo:P-0202', group: 'undo', next: 'accept', mayAccept: 'yes' },
    { key: 'prop:Q-0003', group: 'prop', kind: 'removeCopy', next: 'confirm', mayConfirm: 'yes' },
    { key: 'tus:P-0301', group: 'tus', next: 'accept', mayAccept: 'yes' },
  ];
  const g = AP.groupRows(rows);
  // Proposals first, one group a kind (in the order the kinds were registered), then the rest in GROUPS' order.
  const props = g.slice(0, 2).map((x) => [x.key, x.n, x.toAccept, x.toConfirm, x.toDismiss]).sort();
  assert.deepStrictEqual(props, [['prop:removeCopy', 1, 0, 1, 0], ['prop:setAmount', 2, 1, 1, 0]]);
  assert.deepStrictEqual(g.slice(2).map((x) => [x.key, x.n, x.toAccept, x.toConfirm, x.toDismiss]), [['tus', 1, 1, 0, 0], ['undo', 1, 1, 0, 0], ['flag', 1, 0, 0, 1]]);
  assert.match(g.find((x) => x.key === 'prop:setAmount').label, /^Proposals: set to the bank amount$/);
  assert.deepStrictEqual(AP.countsOf(rows), { n: 6, mine: 5, toAccept: 3, toConfirm: 1, below: { n: 1, mine: 1, toAccept: 1, toConfirm: 0 } }, 'Q-0002 waits for a different admin, not this one');
});

test('opened counts for 12 hours, for this admin only (any capitals)', () => {
  const now = Date.parse('2026-12-20T12:00:00Z');
  const opened = [{ email: 'B@test.local', at: new Date(now - 11 * 36e5) }, { email: 'c@test.local', at: new Date(now - 13 * 36e5) }];
  assert.ok(AP.openedFresh(opened, 'b@test.local', now));
  assert.ok(!AP.openedFresh(opened, 'c@test.local', now), 'opened 13 hours ago: open it again');
  assert.ok(!AP.openedFresh(opened, 'a@test.local', now));
  assert.match(AP.openBlock('undo:P-0202', [], 'a@test.local', now), /Open P-0202 first \(tap its line\), so its slip and bank line are shown to you/);
});

test('the undo suggestion through two admins: never who accepted it, the admin Claude works for, the recorder or one\'s own membership', () => {
  const p = { no: 'P-0202', bp: 'BP-0042', recordedBy: 'rec@test.local', robotUndo: { copyOf: 'P-0201' } };
  const who = (email, extra) => ({ email, name: email, ...extra });
  assert.strictEqual(AP.undoAcceptBlock(p, who('a@test.local')), '');
  assert.match(AP.undoAcceptBlock(p, who('c@test.local', { bp: 'BP-0042' })), /your own membership/);
  assert.match(AP.undoAcceptBlock(p, who('x', { robot: true })), /Claude \(the robot\) cannot/);
  assert.match(AP.undoConfirmBlock(p, who('b@test.local')), /must be accepted by a full admin first/);
  const acc = { ...p, robotUndo: { ...p.robotUndo, accepted: { by: 'Admin a', byEmail: 'a@test.local' } } };
  assert.match(AP.undoAcceptBlock(acc, who('b@test.local')), /already accepted/);
  assert.strictEqual(AP.undoConfirmBlock(acc, who('b@test.local'), 'owner@test.local'), '');
  assert.match(AP.undoConfirmBlock(acc, who('A@test.local'), 'owner@test.local'), /You accepted P-0202/);
  assert.match(AP.undoConfirmBlock(acc, who('owner@test.local'), 'owner@test.local'), /Claude works for you/);
  assert.match(AP.undoConfirmBlock(acc, who('rec@test.local'), 'owner@test.local'), /You recorded or added P-0202/);
  assert.match(AP.undoConfirmBlock(acc, who('c@test.local', { bp: 'bp-0042' }), 'owner@test.local'), /your own membership/);
  assert.match(AP.undoConfirmBlock({ ...acc, robotUndo: { ...acc.robotUndo, dismissed: { by: 'x' } } }, who('b@test.local')), /no suggestion/);
});

test('an ask: a payment or a saved bank line and a short note, never a cellphone, ID or account number', () => {
  assert.deepStrictEqual(AP.cleanAsk({ what: 'payment', no: 'P-0101', note: '  bank   shows R75\n' }), { what: 'payment', ref: 'P-0101', note: 'bank shows R75' });
  assert.deepStrictEqual(AP.cleanAsk({ what: 'line', key: KEY }), { what: 'line', ref: KEY, note: '' });
  assert.match(AP.cleanAsk({ what: 'member', no: 'BP-0001' }).error, /payment or a bank line/);
  assert.match(AP.cleanAsk({ what: 'payment', no: 'BP-0001' }).error, /Payment not found/);
  assert.match(AP.cleanAsk({ what: 'line', key: 'nope' }).error, /Unknown bank line/);
  for (const n of ['call 0821234567', 'ID 8001015009087', 'acc 1234 5678 90']) assert.match(AP.cleanAsk({ what: 'payment', no: 'P-0101', note: n }).error, /cellphone, ID or account number/, n);
  assert.strictEqual(AP.cleanAsk({ what: 'payment', no: 'P-0101', note: 'x'.repeat(300) }).note.length, 160);
});

test("Claude's answer is checked: its own proposal or flag, made after the ask, about the same thing; or why it cannot, in fixed words", () => {
  const ask = { no: 'A-0001', what: 'payment', ref: 'P-0101', status: 'open', at: t('2026-12-10') };
  assert.strictEqual(AP.answerBlock(ask, { by: 'cannot', why: 'hand' }), '');
  assert.match(AP.answerBlock(ask, { by: 'cannot', why: 'my own words' }), /Say why with one of/);
  const q = { no: 'Q-0001', createdAt: t('2026-12-11'), target: { payNo: 'P-0101' }, change: {} };
  assert.strictEqual(AP.answerBlock(ask, { by: 'proposal', ref: 'Q-0001' }, q), '');
  assert.match(AP.answerBlock(ask, { by: 'proposal', ref: 'Q-0001' }, { ...q, createdAt: t('2026-12-09') }), /made before A-0001 was asked/);
  assert.match(AP.answerBlock(ask, { by: 'proposal', ref: 'Q-0001' }, { ...q, target: { payNo: 'P-0999' } }), /not about P-0101/);
  assert.match(AP.answerBlock(ask, { by: 'proposal', ref: 'Q-0001' }, null), /not found/);
  const f = { id: 'F-0002', robot: true, createdAt: t('2026-12-11'), target: { no: 'P-0101' } };
  assert.strictEqual(AP.answerBlock(ask, { by: 'flag', ref: 'F-0002' }, f), '');
  assert.match(AP.answerBlock(ask, { by: 'flag', ref: 'F-0002' }, { ...f, target: { no: 'P-0102' } }), /not about P-0101/);
  assert.match(AP.answerBlock({ ...ask, status: 'answered' }, { by: 'cannot', why: 'hand' }), /already answered/);
  assert.match(AP.answerBlock(ask, { by: 'accept' }), /Answer with a proposal, a flag, or why Claude cannot/);
  for (const w of Object.values(AP.CANNOT)) assert.ok(!/\d{9,}/.test(w) && w.length < 120, w);
});

/* ---------------- the inbox on the store ---------------- */

test('the inbox lists everything Claude left, grouped with counts; the money check\'s matches and asked ones are not in it twice', async () => {
  world();
  const q = await propose();
  const r = await rowsOf('a');
  assert.deepStrictEqual(r.rows.map((x) => x.key).sort(), [`flag:F-0001`, `prop:${q.no}`, 'tie:' + KEY2, 'tus:P-0301', 'undo:P-0202'].sort(), 'never the money check\'s suggestion (KEY3)');
  assert.deepStrictEqual(r.groups.map((g) => [g.key, g.n]), [['prop:setAmount', 1], ['tus', 1], ['tie', 1], ['undo', 1], ['flag', 1]]);
  const p = row(r, `prop:${q.no}`);
  assert.deepStrictEqual([p.next, p.mayAccept, p.amount, p.bps, p.opened], ['accept', 'yes', 75, ['BP-0001'], false]);
  assert.match(p.what, new RegExp(`^${q.no} `));
  assert.strictEqual(p.why, REASON);
  assert.match(row(r, 'tus:P-0301').what, /P-0301 BP-0050: top-up of R25 to R75/);
  assert.match(row(r, 'undo:P-0202').what, /Undo P-0202 BP-0042 R75: a copy of P-0201/);
  assert.deepStrictEqual(r.limits, { money: 10, records: 25, step: 25, openHours: 12 });
  assert.deepStrictEqual((await adminApprovals(as('a', { op: 'count' }))).counts, { n: 5, mine: 5, toAccept: 4, toConfirm: 0, below: { n: 1, mine: 1, toAccept: 1, toConfirm: 0 } });
  // c is BP-0042's own admin: the undo suggestion is not theirs to accept.
  assert.match(row(await rowsOf('c'), 'undo:P-0202').mayAccept, /your own membership/);
});

test('members, limited admins and Claude never use the inbox; Claude only reads the asks and answers one', async () => {
  world();
  for (const f of [adminApprovals, adminApprovalOpen, adminApprovalsDecide, adminClaudeAsk]) {
    await assert.rejects(f(robot({ key: 'undo:P-0202', keys: ['undo:P-0202'], step: 'accept', what: 'payment', no: 'P-0101' })), /robot|Claude/i, `${f.name || 'call'}: never Claude`);
    await assert.rejects(f(member({ key: 'undo:P-0202', keys: ['undo:P-0202'], step: 'accept' })), (e) => !!e, 'never a member');
    await assert.rejects(f(as('look', { key: 'undo:P-0202', keys: ['undo:P-0202'], step: 'accept' })), /full admin|not allowed|permission/i, 'never a limited admin');
  }
  for (const f of ['adminApprovals', 'adminApprovalOpen', 'adminApprovalsDecide', 'adminClaudeAsk']) { assert.ok(!ROBOT_ACTIONS.has(f), f); assert.ok(!robotMay(f), f); }
  assert.ok(ROBOT_ACTIONS.has('adminClaudeAsks'));
  for (const f of ['adminApprovals', 'adminApprovalOpen', 'adminApprovalsDecide', 'adminClaudeAsk', 'adminClaudeAsks']) { assert.ok(ACTION_NAMES.includes(f), f);
  assert.match(src('supabase/functions/api/lib/app.js'), /const VIEW_CALLS = new Set\(\['read', 'helpInfo', 'joinInfo', 'memberRequests', 'memberHold', 'memberBoost'\]\)/, 'a view as a member never reaches them'); }
  // Nobody reads the asks or who opened what from a browser.
  for (const tok of [{ email: 'owner@test.local', email_verified: true }, { member: true, bp: 'BP-0001', sid: SID }])
    for (const p of [`${S}/claudeAsks/A-0001`, `${S}/approvalOpens/undo_P-0202`, `${S}/private/claudeAsks`]) assert.strictEqual(await canRead(tok, p, {}).catch(() => false), false, p);
  // Nothing in the member site knows about it.
  for (const f of ['app.js', 'backend.js']) assert.ok(!/adminApprovals|adminClaudeAsk|claudeAsks/.test(src(`web/member/${f}`)), f);
});

test('opening a row shows its slip and bank line to this admin, keeps it (on the proposal too) and logs it', async () => {
  world();
  const q = await propose();
  await adminApprovalsDecide(as('a', { step: 'accept', keys: [`prop:${q.no}`] }));
  const ev = await adminApprovalOpen(as('b', { key: `prop:${q.no}` }));
  assert.deepStrictEqual(ev.slips.map((s) => s.payNo), ['P-0101']);
  assert.match(ev.slips[0].url, /^https:\/\/files\.invalid\//);
  assert.deepStrictEqual(ev.lines, [{ key: KEY, d: '2026-12-03', in: 75, bal: 1075, desc: 'INVENTED LINE' }]);
  const prop = docs[`${S}/proposals/${q.no}`];
  assert.deepStrictEqual(prop.opened.filter((o) => o.email === 'b@test.local').map((o) => [!!o.slip, !!o.line]), [[true, true]], 'kept on the proposal, as on its card');
  assert.deepStrictEqual(docs[`${S}/approvalOpens/prop_${q.no}`].opened.map((o) => [o.email, o.slips, o.lines]), [['b@test.local', 1, 1]]);
  assert.match(logs('Opened in Approvals')[0].details, new RegExp(`prop:${q.no}: 1 slip \\(P-0101\\), 1 bank line`));
  assert.strictEqual(logs("Opened for Claude's proposal").length, 2, 'the slip and the line, as on the card');
  assert.strictEqual(row(await rowsOf('b'), `prop:${q.no}`).opened, true);
  assert.strictEqual(row(await rowsOf('a'), `prop:${q.no}`).opened, false, 'only for the admin who opened it');
  // The undo suggestion: both slips, and Claude's reading of the bank line.
  const u = await adminApprovalOpen(as('b', { key: 'undo:P-0202' }));
  assert.deepStrictEqual(u.slips.map((s) => s.payNo), ['P-0202']);
  assert.ok(u.facts.some(([k, v]) => k === 'Copy of' && v === 'P-0201'));
  await assert.rejects(adminApprovalOpen(as('b', { key: 'undo:P-0201' })), /no undo suggestion/);
  await assert.rejects(adminApprovalOpen(as('b', { key: '../members/BP-0001' })), /Not found/);
});

test('expand, then confirm several at once: each checked by its own route, and the answer says which went through and why not', async () => {
  world();
  const q = await propose();
  // Step A: Admin a accepts all four (the top-up is asked at once: a top-up is its own two-admin step, in To do and here).
  const acc = await adminApprovalsDecide(as('a', { step: 'accept', keys: [`prop:${q.no}`, 'undo:P-0202', 'tus:P-0301', `tie:${KEY2}`] }));
  assert.deepStrictEqual(acc.results.map((x) => [x.key, x.ok]), [[`prop:${q.no}`, true], ['undo:P-0202', true], ['tus:P-0301', true], [`tie:${KEY2}`, true]], JSON.stringify(acc.results));
  assert.strictEqual(pay('P-0202').robotUndo.accepted.byEmail, 'a@test.local');
  assert.strictEqual(pay('P-0202').status, 'confirmed', 'accepting changes no money');
  const topUp = Object.values(docs).find((d) => d && d.topUpOf === 'P-0301');
  assert.strictEqual(topUp.status, 'to-check');
  const fix = Object.values(docs).find((d) => d && d.kind === 'tieLines' && d.approvals);
  assert.ok(fix, 'the tie is asked as a fix the inbox shows');
  const r = await rowsOf('b');
  assert.deepStrictEqual(r.rows.filter((x) => x.next === 'confirm').map((x) => x.key).sort(), [`fix:${fix.no}`, `prop:${q.no}`, `tuw:${topUp.no}`, 'undo:P-0202'].sort());
  const all = [`prop:${q.no}`, 'undo:P-0202', `tuw:${topUp.no}`, `fix:${fix.no}`];
  // Not opened: nothing goes through.
  const none = await adminApprovalsDecide(as('b', { step: 'confirm', keys: all }));
  assert.strictEqual(none.done, 0);
  for (const x of none.results) assert.match(x.error, /first \(tap its line\)/, x.key);
  assert.strictEqual(pay('P-0101').amount, 150);
  // Admin a opens them all: still never step B of what they accepted.
  for (const k of all) await adminApprovalOpen(as('a', { key: k }));
  const self = await adminApprovalsDecide(as('a', { step: 'confirm', keys: all }));
  assert.strictEqual(self.done, 0, JSON.stringify(self.results));
  assert.match(self.results.find((x) => x.key === 'undo:P-0202').error, /You accepted P-0202/);
  assert.match(self.results.find((x) => x.key === `prop:${q.no}`).error, new RegExp(`You accepted ${q.no}`), 'the proposal route\'s own reason');
  // The admin Claude works for, and the recorder, are refused for the money ones.
  for (const k of all) await adminApprovalOpen(as('owner', { key: k }));
  const boss = await adminApprovalsDecide(as('owner', { step: 'confirm', keys: [`prop:${q.no}`, 'undo:P-0202'] }));
  assert.deepStrictEqual(boss.results.map((x) => x.ok), [false, false]);
  assert.match(boss.results[1].error, /Claude works for you/);
  assert.match(boss.results[0].error, /Claude works for you/, 'the proposal route\'s own reason');
  for (const k of all) await adminApprovalOpen(as('rec', { key: k }));
  const recd = await adminApprovalsDecide(as('rec', { step: 'confirm', keys: [`prop:${q.no}`, 'undo:P-0202'] }));
  assert.deepStrictEqual(recd.results.map((x) => x.ok), [false, false], JSON.stringify(recd.results));
  // Admin b opens and confirms all four in one tap.
  for (const k of all) await adminApprovalOpen(as('b', { key: k }));
  const done = await adminApprovalsDecide(as('b', { step: 'confirm', keys: all }));
  assert.deepStrictEqual(done.results.map((x) => [x.key, x.ok]), all.map((k) => [k, true]), JSON.stringify(done.results));
  assert.strictEqual(pay('P-0101').amount, 75, 'the proposal is made');
  assert.strictEqual(pay('P-0202').status, 'undone', 'the copy is undone');
  assert.strictEqual(docs[`${S}/payments/${topUp.no}`].status, 'confirmed', 'the top-up is confirmed');
  assert.ok(docs[`${S}/statementLines/${KEY2}`], 'the line is tied');
  assert.match(logs('Approvals').at(-1).details, /^4 of 4 confirmed/);
  assert.strictEqual(logs("Confirmed Claude's undo suggestion").length, 1);
  assert.strictEqual((await rowsOf('b')).rows.filter((x) => x.next === 'confirm').length, 0, 'nothing left to confirm');
});

test('turn several down with one reason chip; a top-up waiting in To do is turned down there', async () => {
  world();
  const q = await propose();
  await assert.rejects(adminApprovalsDecide(as('a', { step: 'reject', keys: [`prop:${q.no}`] })), /Choose why/);
  const r = await adminApprovalsDecide(as('a', { step: 'reject', chip: 'wrong', keys: [`prop:${q.no}`, 'undo:P-0202', 'tus:P-0301', `tie:${KEY2}`, 'flag:F-0001'] }));
  assert.deepStrictEqual(r.results.map((x) => x.ok), [true, true, true, true, true], JSON.stringify(r.results));
  assert.strictEqual(docs[`${S}/proposals/${q.no}`].status, 'rejected');
  assert.strictEqual(docs[`${S}/proposals/${q.no}`].rejected.chip, 'wrong');
  assert.ok(pay('P-0202').robotUndo.dismissed);
  assert.ok(!pay('P-0301').topUpSuggest);
  assert.strictEqual(docs[`${S}/bankLines/${KEY2}`].suggest, null);
  assert.strictEqual(docs[`${S}/bankLines/${KEY2}`].suggestDismissed.chip, 'wrong');
  assert.strictEqual(docs[`${S}/claudeFlags/F-0001`].status, 'dismissed');
  assert.match(docs[`${S}/claudeFlags/F-0001`].dismissed.why, /Wrong record \(Approvals\)/);
  assert.strictEqual(docs[`${S}/bankLines/${KEY3}`].suggest.from, 'check', 'the money check\'s suggestion is not touched');
  assert.deepStrictEqual((await rowsOf('a')).rows, []);
});

test('the limits are checked first, from the records (never from what the page says)', async () => {
  world();
  const keys = Array.from({ length: 11 }, (_, i) => `undo:P-${String(5000 + i)}`);
  await assert.rejects(adminApprovalsDecide(as('b', { step: 'confirm', keys })), /At most 10 that change money/);
  await assert.rejects(adminApprovalsDecide(as('b', { step: 'confirm', keys: ['undo:P-0202', 'undo:P-0202'] })), /ticked twice/);
  await assert.rejects(adminApprovalsDecide(as('b', { step: 'confirm', keys: ['members/BP-0001'] })), /Not found/);
  // A flag cannot be accepted or confirmed: only looked at and dismissed.
  const f = await adminApprovalsDecide(as('b', { step: 'accept', keys: ['flag:F-0001'] }));
  assert.match(f.results[0].error, /nothing to accept/);
});

test('Ask Claude to fix this: kept for Claude, one open ask a payment, never one\'s own membership; Claude answers by proposal or says why not', async () => {
  world();
  const a1 = await adminClaudeAsk(as('a', { what: 'payment', no: 'P-0101', note: 'bank shows R75' }));
  assert.strictEqual(a1.no, 'A-0001');
  assert.deepStrictEqual(docs[`${S}/claudeAsks/A-0001`].status, 'open');
  await assert.rejects(adminClaudeAsk(as('b', { what: 'payment', no: 'P-0101' })), /already asked about this \(A-0001\)/);
  await assert.rejects(adminClaudeAsk(as('c', { what: 'payment', no: 'P-0202' })), /own/);
  await assert.rejects(adminClaudeAsk(as('a', { what: 'payment', no: 'P-0999' })), /Payment not found/);
  await assert.rejects(adminClaudeAsk(as('a', { what: 'line', key: 'L0000000000000000' })), /not saved/);
  const a2 = await adminClaudeAsk(as('b', { what: 'line', key: KEY2 }));
  assert.ok(logs('Asked Claude to fix this').length === 2);
  // Claude reads them: numbers and the note, never who asked.
  const list = await adminClaudeAsks(robot({}));
  assert.deepStrictEqual(list.asks.map((x) => [x.no, x.what, x.ref, x.note, x.status]), [['A-0001', 'payment', 'P-0101', 'bank shows R75', 'open'], [a2.no, 'line', KEY2, '', 'open']]);
  assert.ok(list.asks.every((x) => !('askedBy' in x)), 'never who asked');
  // A person cannot answer for Claude; Claude cannot answer with a proposal about something else, or one made before the ask.
  await assert.rejects(adminClaudeAsks(as('a', { op: 'answer', no: 'A-0001', by: 'cannot', why: 'hand' })), /Only Claude answers/);
  const q = await propose();
  await assert.rejects(adminClaudeAsks(robot({ op: 'answer', no: a2.no, by: 'proposal', ref: q.no })), /is not about/);
  // The answer by proposal: the ask is answered; the proposal waits in the inbox like any other (Claude did nothing more).
  const ans = await adminClaudeAsks(robot({ op: 'answer', no: 'A-0001', by: 'proposal', ref: q.no }));
  assert.strictEqual(ans.status, 'answered');
  assert.deepStrictEqual(docs[`${S}/claudeAsks/A-0001`].answer.ref, q.no);
  await assert.rejects(adminClaudeAsks(robot({ op: 'answer', no: 'A-0001', by: 'cannot', why: 'hand' })), /already answered/);
  assert.strictEqual(docs[`${S}/proposals/${q.no}`].status, 'proposed', 'answering accepts nothing');
  // The answer "cannot": shown in the inbox, in fixed words, until an admin has looked at it.
  await adminClaudeAsks(robot({ op: 'answer', no: a2.no, by: 'cannot', why: 'unclear' }));
  const r = await rowsOf('a');
  assert.strictEqual(row(r, `ask:${a2.no}`).why, AP.CANNOT.unclear);
  await adminApprovalsDecide(as('a', { step: 'reject', chip: 'fixed', keys: [`ask:${a2.no}`] }));
  assert.strictEqual(docs[`${S}/claudeAsks/${a2.no}`].status, 'seen');
  assert.ok(!row(await rowsOf('a'), `ask:${a2.no}`));
  // The ask can be made again once answered.
  assert.ok((await adminClaudeAsk(as('a', { what: 'payment', no: 'P-0101' }))).no);
});

test('the robot side: its tools list the asks and the skill and agent read them at the start of every run', () => {
  assert.match(src('tools/money/robot.mjs'), /adminClaudeAsks/);
  assert.match(src('.claude/skills/bank-statement-check/SKILL.md'), /Ask Claude to fix this/);
  assert.match(src('.claude/agents/money-checker.md'), /asks/i);
});

test('the admin site: Approvals at the top of To do, the page in the app shell, and the old ways folded under "Do it by hand instead"', () => {
  assert.match(src('web/admin/approvals.js'), /adminApprovalsDecide/);
  assert.match(src('web/admin/sw.js'), /approvals\.js/);
  assert.match(src('web/admin/todo.js'), /data-go="inbox"[^\n]*>Approvals<small>/);
  assert.match(src('web/admin/todo.js'), /\$\{line \? `<div class="today tdtop">\$\{line\}<\/div>` : ''\}\s*\$\{appr/, 'at the top of To do, above the next thing to do');
  assert.match(src('web/admin/adminnav.js'), /inbox: 'todo'/);
  assert.match(src('web/admin/fixmoney.js'), /listRow\('inbox'/);
  assert.match(src('web/admin/calls.js'), /listRow\('inbox', 'Approvals', c \? approvalsSub\(c\) : '', c \? c\.me : 0\)/, '2.90.0: also in Money (the quick wins: one name, the For me number)');
  assert.match(src('web/admin/app.js'), /if \(v === 'inbox'\) return approvalsView\(\)/);
  assert.match(src('web/admin/todoitems.js'), /I recorded this by mistake/, '2.93.0: withdrawing your own recording is in the Reject dialog');
  // Tidier screens part 2 (26 Dec 2026): the member page asks what is wrong first (fixpick.js); Ask Claude is one of the cases there.
  assert.match(src('web/admin/super.js'), /\$\{pickHtml\(list\[0\]\.no\)\}[\s\S]*data-fx="claude"[^>]*><button[^>]*data-askclaude="payment"/);
});

/* ---------------- 2.87.2: the review of 2.87.0 ---------------- */

test('2.87.2 opening: a slip that should show and did not fails the open and keeps nothing; a money row with nothing to show too', async () => {
  world();
  await adminApprovalsDecide(as('a', { step: 'accept', keys: ['undo:P-0202'] }));
  const failing = async () => { throw new Error('storage is down'); };
  env.files.signedUrl = failing;
  await assert.rejects(adminApprovalOpen(as('b', { key: 'undo:P-0202' })), /^Error: Could not load the slip of P-0202; try again\.$/);
  assert.strictEqual(docs[`${S}/approvalOpens/undo_P-0202`], undefined, 'nothing kept as opened');
  assert.strictEqual(logs('Opened in Approvals').length, 0, 'nothing logged');
  assert.strictEqual(row(await rowsOf('b'), 'undo:P-0202').opened, false);
  const conf = await adminApprovalsDecide(as('b', { step: 'confirm', keys: ['undo:P-0202'] }));
  assert.match(conf.results[0].error, /Open P-0202 first/);
  assert.strictEqual(pay('P-0202').status, 'confirmed');
  // A proposal's slip the same (its own route could not make the link): nothing kept on the proposal either.
  const q = await propose();
  await assert.rejects(adminApprovalOpen(as('b', { key: `prop:${q.no}` })), /Could not load the slip of P-0101; try again/);
  assert.strictEqual(docs[`${S}/approvalOpens/prop_${q.no}`], undefined);
  assert.ok(!(docs[`${S}/proposals/${q.no}`].opened || []).length, 'not opened on the proposal');
  // A slip moved to Google Drive still opens there.
  docs[`${S}/payments/P-0202`].driveUrl = 'https://drive.google.com/file/d/invented';
  const viaDrive = await adminApprovalOpen(as('b', { key: 'undo:P-0202' }));
  assert.deepStrictEqual(viaDrive.slips, [{ payNo: 'P-0202', drive: 'https://drive.google.com/file/d/invented' }]);
  // A row that changes money with neither a slip nor a saved bank line: not opened.
  world();
  await adminApprovalsDecide(as('a', { step: 'accept', keys: ['undo:P-0202'] }));
  delete docs[`${S}/payments/P-0202`].file;
  await assert.rejects(adminApprovalOpen(as('b', { key: 'undo:P-0202' })), /Could not load a slip or a bank line for P-0202; try again/);
  assert.strictEqual(docs[`${S}/approvalOpens/undo_P-0202`], undefined);
  // A flag (notes) with nothing to show still opens: it is only looked at.
  docs[`${S}/claudeFlags/F-0001`].target = { bp: 'BP-0050' };
  const fl = await adminApprovalOpen(as('b', { key: 'flag:F-0001' }));
  assert.deepStrictEqual([fl.slips.length, fl.lines.length], [0, 0]);
  // The page says it in the row, and keeps nothing as opened.
  assert.match(src('web/admin/approvals.js'), /\(e\) => \{[\s\S]{0,200}el\.innerHTML = `<p class="msg err" role="alert">\$\{esc\(e\.message \|\| 'Could not load the slip; try again\.'\)\}<\/p>`/);
});

test('2.87.2 the inbox confirms and turns down only fixes asked from it: a tie or the repairs', async () => {
  assert.strictEqual(AP.inboxFixBlock({ no: 'F-0900', kind: 'tieLines', approvals: true }), '');
  assert.strictEqual(AP.inboxFixBlock({ no: 'F-0900', kind: 'bankRepair', approvals: true }), '');
  assert.match(AP.inboxFixBlock({ no: 'F-0900', kind: 'tieLines' }), /F-0900 was not asked from Approvals\. Decide it in To do\./);
  assert.match(AP.inboxFixBlock({ no: 'F-0900', kind: 'creditAdd', approvals: true }), /not asked from Approvals/);
  assert.match(AP.inboxFixBlock(null, 'F-0900'), /F-0900: fix not found/);
  world();
  const fx = (no, kind, extra) => { docs[`${S}/fixes/${no}`] = { no, kind, status: 'to-check', summary: 'invented', reason: 'invented', askedBy: 'Admin a', askedByEmail: 'a@test.local', at: t('2026-12-10'), data: {}, ...extra }; };
  fx('F-0900', 'tieLines', {});
  fx('F-0901', 'creditAdd', { approvals: true });
  for (const no of ['F-0900', 'F-0901']) {
    await assert.rejects(adminApprovalOpen(as('b', { key: `fix:${no}` })), /not asked from Approvals/);
    docs[`${S}/approvalOpens/fix_${no}`] = { opened: [{ email: 'b@test.local', at: new Date(), v: AP.versionOf(`fix:${no}`, docs[`${S}/fixes/${no}`]) }] };
    const c = await adminApprovalsDecide(as('b', { step: 'confirm', keys: [`fix:${no}`] }));
    assert.match(c.results[0].error, new RegExp(`${no} was not asked from Approvals`), no);
    const r = await adminApprovalsDecide(as('b', { step: 'reject', chip: 'wrong', keys: [`fix:${no}`] }));
    assert.match(r.results[0].error, /not asked from Approvals/, no);
    assert.strictEqual(docs[`${S}/fixes/${no}`].status, 'to-check', `${no} is untouched`);
  }
  await assert.rejects(adminApprovalOpen(as('b', { key: 'fix:F-0999' })), /fix not found/);
});

test('2.87.2 the undo check knows recordedByEmail, and names whatever their capitals', () => {
  const acc = { by: 'Admin a', byEmail: 'a@test.local' };
  const who = (email, name, extra) => ({ email, name, ...extra });
  const p = (extra) => ({ no: 'P-0202', bp: 'BP-0042', robotUndo: { copyOf: 'P-0201', accepted: acc }, ...extra });
  // The record keeps a name in recordedBy and the email in recordedByEmail (two admins recording credit, admindoubles.js).
  assert.match(AP.undoConfirmBlock(p({ recordedBy: 'Admin rec', recordedByEmail: 'REC@test.local' }), who('rec@test.local', 'Someone else')), /You recorded or added P-0202/);
  // Only names: the same name, other capitals and spaces.
  assert.match(AP.undoConfirmBlock(p({ recordedBy: 'Admin  REC' }), who('rec2@test.local', 'admin rec')), /You recorded or added/);
  assert.match(AP.undoConfirmBlock(p({ recordedByName: 'Admin Rec' }), who('rec2@test.local', 'ADMIN REC')), /You recorded or added/);
  assert.match(AP.undoConfirmBlock(p({ proofAddedBy: 'Admin Rec' }), who('rec2@test.local', 'admin rec')), /You recorded or added/);
  // Someone else may.
  assert.strictEqual(AP.undoConfirmBlock(p({ recordedBy: 'Admin rec', recordedByEmail: 'rec@test.local', proofAddedBy: 'Admin rec' }), who('b@test.local', 'Admin b')), '');
  assert.ok(!AP.madeBy({ recordedBy: 'rec@test.local' }, who('b@test.local', 'rec@test.local')), 'an email is never compared as a name');
});

test('2.87.2 an opening counts only for the version opened: a suggestion replaced under the same key must be opened again', async () => {
  const u = { no: 'P-0202', robotUndo: { copyOf: 'P-0201', at: t('2026-12-05') } };
  const v = AP.versionOf('undo:P-0202', u);
  assert.strictEqual(v, `P-0202|P-0201|${Date.parse('2026-12-05')}`);
  assert.notStrictEqual(AP.versionOf('undo:P-0202', { ...u, robotUndo: { copyOf: 'P-0203', at: t('2026-12-05') } }), v, 'another copy');
  assert.notStrictEqual(AP.versionOf('undo:P-0202', { ...u, robotUndo: { copyOf: 'P-0201', at: t('2026-12-06') } }), v, 'suggested again');
  assert.strictEqual(AP.versionOf('undo:P-0202', { ...u, robotUndo: { ...u.robotUndo, accepted: { by: 'x' } } }), v, 'accepting it is the same version');
  assert.notStrictEqual(AP.versionOf('prop:Q-0001', { createdAt: t('2026-12-05') }), AP.versionOf('prop:Q-0001', { createdAt: t('2026-12-05'), accepted: { at: t('2026-12-06') } }));
  assert.notStrictEqual(AP.versionOf('tie:L1', { suggest: { at: t('2026-12-05'), payNos: ['P-0401'] } }), AP.versionOf('tie:L1', { suggest: { at: t('2026-12-05'), payNos: ['P-0402'] } }));
  assert.strictEqual(AP.versionOf('undo:P-0202', null), '');
  const now = Date.parse('2026-12-20T12:00:00Z'), at = new Date(now - 36e5);
  assert.ok(AP.openedFresh([{ email: 'b@test.local', at, v }], 'b@test.local', now, v));
  assert.ok(!AP.openedFresh([{ email: 'b@test.local', at, v: 'other' }], 'b@test.local', now, v));
  assert.ok(!AP.openedFresh([{ email: 'b@test.local', at }], 'b@test.local', now, v), 'an opening kept before 2.87.2 has no version');
  assert.match(AP.openBlock('undo:P-0202', [{ email: 'b@test.local', at, v: 'other' }], 'b@test.local', now, v), /P-0202 changed since you opened it\. Open it again/);
  // On the store: B opens the accepted undo suggestion, then Claude suggests it again (another copy): B must open it again.
  world();
  await adminApprovalsDecide(as('a', { step: 'accept', keys: ['undo:P-0202'] }));
  await adminApprovalOpen(as('b', { key: 'undo:P-0202' }));
  assert.strictEqual(docs[`${S}/approvalOpens/undo_P-0202`].opened[0].v, AP.versionOf('undo:P-0202', pay('P-0202')));
  assert.strictEqual(row(await rowsOf('b'), 'undo:P-0202').opened, true);
  docs[`${S}/payments/P-0202`].robotUndo = { ...pay('P-0202').robotUndo, copyOf: 'P-0401', at: t('2026-12-07') };
  assert.strictEqual(row(await rowsOf('b'), 'undo:P-0202').opened, false, 'shown as not opened');
  const c = await adminApprovalsDecide(as('b', { step: 'confirm', keys: ['undo:P-0202'] }));
  assert.match(c.results[0].error, /P-0202 changed since you opened it/);
  assert.strictEqual(pay('P-0202').status, 'confirmed');
  docs[`${S}/payments/P-0202`].robotUndo.copyOf = 'P-0201';
  await adminApprovalOpen(as('b', { key: 'undo:P-0202' }));
  const ok2 = await adminApprovalsDecide(as('b', { step: 'confirm', keys: ['undo:P-0202'] }));
  assert.ok(ok2.results[0].ok, JSON.stringify(ok2.results));
  assert.strictEqual(pay('P-0202').status, 'undone');
});

test('2.87.2 turn-down notes never hold 9 or more digits (spaced too); nothing is turned down', async () => {
  for (const n of ['call 0821234567', 'ID 800101 5009 087', 'acc 1234.5678.90', '082-123-4567']) { assert.ok(AP.longNumber(n), n); assert.match(AP.noteBlock(n), /cellphone, ID or account number \(9 or more digits\)\. Nothing was turned down/, n); }
  for (const n of ['', 'R75 on 3 Dec', 'P-0101 and P-0202', null]) assert.strictEqual(AP.noteBlock(n), '', String(n));
  assert.match(AP.cleanAsk({ what: 'payment', no: 'P-0101', note: 'acc 1234 5678 90' }).error, /Nothing was saved/, 'the ask uses the same check');
  world();
  const q = await propose();
  await assert.rejects(adminApprovalsDecide(as('a', { step: 'reject', chip: 'wrong', note: 'phoned 082 123 4567', keys: [`prop:${q.no}`, 'flag:F-0001'] })), /cellphone, ID or account number/);
  assert.strictEqual(docs[`${S}/proposals/${q.no}`].status, 'proposed');
  assert.strictEqual(docs[`${S}/claudeFlags/F-0001`].status, 'open');
  assert.strictEqual(logs('Approvals').length, 0);
});

test("2.87.2 To do's count is kept 2 minutes for each admin, read again at once after a decision in the inbox, and never read from a browser", async () => {
  const now = Date.parse('2026-12-20T12:00:00Z');
  const c = { from: new Date(now - 60e3), counts: { n: 1 } };
  assert.strictEqual(AP.COUNT_MS, 120000);
  assert.ok(AP.countFresh(c, null, now));
  assert.ok(!AP.countFresh({ ...c, from: new Date(now - 121e3) }, null, now), 'older than 2 minutes');
  assert.ok(!AP.countFresh(c, { at: new Date(now - 30e3) }, now), 'cleared after it was counted');
  assert.ok(AP.countFresh(c, { at: new Date(now - 90e3) }, now), 'cleared before it was counted');
  assert.ok(!AP.countFresh(null, null, now) && !AP.countFresh({ from: c.from }, null, now));
  world();
  const first = (await adminApprovals(as('a', { op: 'count' }))).counts;
  assert.deepStrictEqual(first, { n: 4, mine: 4, toAccept: 3, toConfirm: 0, below: { n: 1, mine: 1, toAccept: 1, toConfirm: 0 } });
  assert.deepStrictEqual(docs[`${S}/approvalCounts/a@test.local`].counts, first);
  // Something new waits: the kept count is used (no whole inbox read) until 2 minutes have passed or something is decided here.
  docs[`${S}/claudeFlags/F-0002`] = { ...docs[`${S}/claudeFlags/F-0001`], id: 'F-0002', key: 'paid:BP-0050:other', createdAt: t('2026-12-11') };
  assert.deepStrictEqual((await adminApprovals(as('a', { op: 'count' }))).counts, first, 'kept');
  assert.strictEqual((await adminApprovals(as('b', { op: 'count' }))).counts.n, 5, 'kept for each admin: b counts now');
  docs[`${S}/approvalCounts/a@test.local`].from = new Date(Date.now() - 3 * 60e3);
  assert.strictEqual((await adminApprovals(as('a', { op: 'count' }))).counts.n, 5, 'read again after 2 minutes');
  await adminApprovalsDecide(as('b', { step: 'reject', chip: 'fixed', keys: ['flag:F-0002'] }));
  assert.ok(docs[`${S}/private/approvalCounts`].at, 'a decision clears every kept count');
  assert.strictEqual((await adminApprovals(as('a', { op: 'count' }))).counts.n, 4, 'read again at once');
  // The page's full list is always read fresh (and keeps the count it found).
  docs[`${S}/claudeFlags/F-0003`] = { ...docs[`${S}/claudeFlags/F-0001`], id: 'F-0003', key: 'paid:BP-0050:third', createdAt: t('2026-12-12') };
  assert.strictEqual((await rowsOf('a')).counts.n, 5);
  for (const tok of [{ email: 'owner@test.local', email_verified: true }, { member: true, bp: 'BP-0001', sid: SID }])
    for (const p of [`${S}/approvalCounts/a@test.local`, `${S}/private/approvalCounts`]) assert.strictEqual(await canRead(tok, p, {}).catch(() => false), false, p);
});
