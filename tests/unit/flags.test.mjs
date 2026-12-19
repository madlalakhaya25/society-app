// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: the flags admins look at (admins only; a flag stops nothing and decides nothing). Linked accounts, "Watch" for a repeat
// late payer, and a "second look" warning for a death soon after a hold ended. All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import * as F from '../../supabase/functions/api/lib/flags.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminFlags, adminFlagReview, syncFlags } from '../../supabase/functions/api/lib/adminflags.js';
import { memDb } from './memdb.mjs';

const SA = (s) => new Date(s.replace(' ', 'T') + ':00+02:00');
const NOW = SA('2026-12-19 10:00').getTime();
const M = (bp, x = {}) => ({ bp, name: 'Made', surname: 'Up', status: 'active', cell: '', family: [], joinedAt: new Date('2026-09-01T00:00:00Z'), ...x }); // a date with no time (imported): never "joined within 30 minutes"
const whyOf = (flags, a, b) => (flags.find((f) => f.key === `linked:${a}+${b}`) || { why: [] }).why;

test('linked: a shared payer, the same slip file, the same cellphone, the same ID number, the same person on both lists', () => {
  const members = [
    M('BP-0901', { cell: '0820000111', idHash: 'h-same', family: [{ name: 'Pretend', surname: 'Relative', cell: '0820000222' }] }),
    M('BP-0902', { cell: '0820000222', idHash: 'h-same', family: [{ name: 'pretend', surname: 'relative' }] }),
    M('BP-0903'), M('BP-0904', { status: 'left', cell: '0820000111' }),
  ];
  const payers = [{ id: 'PY-0001', pays: ['BP-0901', 'BP-0903'] }];
  const payments = [{ bp: 'BP-0902', fileHash: 'f1' }, { bp: 'BP-0903', fileHash: 'f1' }];
  const flags = F.linkedPairs({ members, payers, payments });
  assert.deepStrictEqual(whyOf(flags, 'BP-0901', 'BP-0903'), ['same payer PY-0001']);
  assert.deepStrictEqual(whyOf(flags, 'BP-0902', 'BP-0903'), ['same slip file']);
  assert.deepStrictEqual(whyOf(flags, 'BP-0901', 'BP-0902'), ['same cellphone (ending 0222)', 'same ID number', 'same name on both family lists (Pretend Relative)']);
  assert.ok(!flags.some((f) => f.bps.includes('BP-0904')), 'a member who left is not flagged');
  assert.strictEqual(F.flagText(flags.find((f) => f.key === 'linked:BP-0901+BP-0903'), 'BP-0903'), 'linked to BP-0901, because same payer PY-0001');
});

test('linked: joined within 30 minutes of each other; not 31 minutes, not imported dates, not a big sign-up day', () => {
  const at = (t) => SA(`2026-12-01 ${t}`);
  const two = F.linkedPairs({ members: [M('BP-0911', { joinedAt: at('10:00') }), M('BP-0912', { joinedAt: at('10:30') }), M('BP-0913', { joinedAt: at('11:01') })] });
  assert.deepStrictEqual(two.map((f) => [f.key, f.why]), [['linked:BP-0911+BP-0912', ['joined within 30 minutes of each other']]]);
  const imported = F.linkedPairs({ members: [M('BP-0921', { joinedAt: new Date('2026-11-01T00:00:00Z') }), M('BP-0922', { joinedAt: new Date('2026-11-01T00:00:00Z') })] });
  assert.deepStrictEqual(imported, [], 'a date with no time (imported) is left out');
  const crowd = F.linkedPairs({ members: ['01', '02', '03', '04', '05'].map((n, i) => M(`BP-09${30 + i}`, { joinedAt: at(`12:${n}`) })) });
  assert.deepStrictEqual(crowd, [], 'five members together: a sign-up day, not a link');
});

test('Watch: on hold 2 or more times in the last 60 days; holds the app lifted itself, and older holds, do not count', () => {
  const h = (since, x = {}) => ({ callId: 'L-0001', since: SA(since), until: SA(since.replace(/ .*/, ' 23:00')), ...x });
  const two = M('BP-0941', { holds: [h('2026-11-01 10:00'), h('2026-12-01 10:00')] });
  const voided = M('BP-0942', { holds: [h('2026-11-01 10:00'), h('2026-12-01 10:00', { void: true })] });
  const old = M('BP-0943', { holds: [h('2026-09-01 10:00'), h('2026-12-01 10:00')] });
  const now = M('BP-0944', { holds: [h('2026-12-01 10:00')], onHold: { since: SA('2026-12-15 10:00'), callId: 'L-0002' } });
  assert.deepStrictEqual(F.latePayers([two, voided, old, now], NOW).map((f) => [f.key, f.why[0]]),
    [['late:BP-0941', 'on hold 2 times in the last 60 days'], ['late:BP-0944', 'on hold 2 times in the last 60 days']]);
});

test('death soon after catching up: within 14 days after the hold ended (past the 72-hour stop) is a warning, never a stop', () => {
  const member = { status: 'active', cell: '0820000901', holds: [{ callId: 'L-0003', since: SA('2026-12-01 10:00'), until: SA('2026-12-04 09:00'), endedBy: 'payment' }] };
  assert.strictEqual(rules.deathSoonAfterHold(member, '2026-12-10'), 'Hold ended 4 Dec, death 6 days later: second look');
  assert.strictEqual(rules.deathSoonAfterHold(member, '2026-12-18'), 'Hold ended 4 Dec, death 14 days later: second look');
  assert.strictEqual(rules.deathSoonAfterHold(member, '2026-12-19'), '', '15 days: nothing');
  assert.strictEqual(rules.deathSoonAfterHold(member, '2026-12-06'), '', 'inside the 72 hours: that is a stop, not this warning');
  assert.strictEqual(rules.deathSoonAfterHold({ holds: [{ ...member.holds[0], void: true }] }, '2026-12-10'), '', 'lifted by the app');
  const review = (dod) => rules.requestReview({ member, person: { role: 'Main member' }, dod, claimantCell: '0820000901', society: {}, now: NOW });
  const r = review('2026-12-10');
  assert.ok(r.warn.includes('Hold ended 4 Dec, death 6 days later: second look'));
  assert.deepStrictEqual(r.hold, [], 'not a stop');
  assert.ok(!review('2026-12-06').warn.some((w) => /second look/.test(w)), 'a stopped death has the stop, not the warning');
  const soon = F.deathsSoon([{ no: 'C-0901', bp: 'BP-0901', dateOfDeath: '2026-12-10', status: 'pending' }, { no: 'C-0902', bp: 'BP-0901', dateOfDeath: '2026-12-10', status: 'paid' }], { 'BP-0901': member });
  assert.deepStrictEqual(soon.map((f) => f.key), ['soon:C-0901'], 'open requests only');
});

test('an admin looks: fine (with a note) closes it until a new reason appears; kept stays to watch', () => {
  const f = { key: 'linked:BP-0901+BP-0902', kind: 'linked', bps: ['BP-0901', 'BP-0902'], why: ['same cellphone (ending 0222)'] };
  assert.strictEqual(F.withReview(f, null).status, 'open');
  const fine = { status: 'fine', note: 'Mother and son', whySeen: F.whyKey(f.why), by: 'Admin A', at: SA('2026-12-18 10:00') };
  assert.strictEqual(F.withReview(f, fine).status, 'fine');
  const more = F.withReview({ ...f, why: [...f.why, 'same slip file'] }, fine);
  assert.deepStrictEqual([more.status, more.again], ['open', true], 'a new reason opens it again');
  assert.strictEqual(F.withReview(f, { status: 'kept', whySeen: 'x' }).status, 'kept');
});

test('2.27.2: a "Watch" flag said fine stays fine when the number of holds changes (3 holds become 2, or a saved 2.26.0 key)', () => {
  const late = (n) => ({ key: 'late:BP-0901', kind: 'late', bps: ['BP-0901'], why: [`on hold ${n} times in the last 60 days`] });
  const fine = { status: 'fine', note: 'Paid late twice, talked to her', whySeen: F.whyKey(late(3).why), by: 'Admin A', at: SA('2026-12-18 10:00') };
  assert.strictEqual(F.whyKey(late(3).why), F.whyKey(late(2).why), 'the key has no count');
  assert.deepStrictEqual([F.withReview(late(2), fine).status, F.withReview(late(2), fine).again], ['fine', false]);
  const saved = { ...fine, whySeen: 'on hold 3 times in the last 60 days' }; // as 2.26.0 saved it, with the count
  assert.strictEqual(F.withReview(late(2), saved).status, 'fine');
  assert.strictEqual(F.withReview(late(2), saved).why[0], 'on hold 2 times in the last 60 days', 'the admins still read the count');
});

/* ---------- the server ---------- */

const SID = 'demo', S = `societies/${SID}`, A = 'a@test.local', L = 'l@test.local';
let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });

test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  docs = {
    [S]: { name: 'Demo', levy: 75, popiaVersion: '2' },
    [`${S}/admins/${A}`]: { email: A, name: 'Admin A', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${L}`]: { email: L, name: 'Admin L', role: 'limited', popia: { version: '2' } },
    [`${S}/members/BP-0901`]: M('BP-0901', { cell: '0820000111' }),
    [`${S}/members/BP-0902`]: M('BP-0902', { cell: '0820000111' }),
  };
  env.db = memDb(docs);
});

test('adminFlags and adminFlagReview: full admins only; "fine" needs a note; both are logged and kept', async () => {
  await assert.rejects(adminFlags(as(L, {})), /full admin|Full admins|permission/i);
  const r = await adminFlags(as(A, {}));
  assert.deepStrictEqual(r.flags.map((f) => [f.key, f.status]), [['linked:BP-0901+BP-0902', 'open']]);
  const key = r.flags[0].key;
  await assert.rejects(adminFlagReview(as(A, { key, status: 'fine', note: '' })), /note/i);
  await adminFlagReview(as(A, { key, status: 'fine', note: 'Husband and wife, one phone' }));
  const after = await adminFlags(as(A, { bp: 'BP-0902' }));
  assert.deepStrictEqual(after.flags.map((f) => [f.status, f.note, f.by]), [['fine', 'Husband and wife, one phone', 'Admin A']]);
  const logs = Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, d]) => d.action);
  assert.ok(logs.includes('Flag looked at: fine'));
  assert.strictEqual(docs[`${S}/members/BP-0901`].flags, undefined, 'nothing is written on the member');
  assert.strictEqual(docs[`${S}/flags/linked_BP-0901+BP-0902`].status, 'fine', 'the record of what the admin said');
});

test('2.27.2: a flag sync that overlaps an admin\'s review never overwrites what the admin said', async () => {
  const id = `${S}/flags/linked_BP-0901+BP-0902`;
  // The admin said "fine" after this sync read the flags (it read none) and before it wrote the new record.
  docs[id] = { key: 'linked:BP-0901+BP-0902', kind: 'linked', bps: ['BP-0901', 'BP-0902'], why: ['same cellphone (ending 0111)'], firstSeen: new Date('2026-12-18T08:00:00Z'),
    status: 'fine', note: 'Husband and wife, one phone', by: 'Admin A', byEmail: A, at: new Date('2026-12-18T09:00:00Z'), whySeen: 'same cellphone (ending 0111)', history: [] };
  const base = env.db;
  env.db = { ...base, collection: (p) => (p.endsWith('/flags') ? { ...base.collection(p), limit: () => ({ get: async () => ({ docs: [] }) }) } : base.collection(p)) };
  try {
    const flags = await syncFlags(SID);
    assert.deepStrictEqual([docs[id].status, docs[id].note, docs[id].by], ['fine', 'Husband and wife, one phone', 'Admin A'], 'the review is kept');
    assert.strictEqual(flags.find((f) => f.key === 'linked:BP-0901+BP-0902').status, 'fine');
  } finally { env.db = base; }
});
