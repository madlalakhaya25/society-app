// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.84.2, "Claude flags for admins" (the owner's decision of 24 Dec 2026: Claude only suggests and flags; people decide). Each kind's
// rule on its own (claudeflags.js, pure), then the whole way on the small in-memory store with the server's own code: Claude leaves a
// flag, the admins read it, Claude can never dismiss it, members and browsers can never read it, a full admin dismisses it with why.
// Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as F from '../../supabase/functions/api/lib/claudeflags.js';
import { adminFlagAdd, adminClaudeFlags, adminFlagDismiss } from '../../supabase/functions/api/lib/adminclaudeflags.js';
import { ROBOT_ACTIONS, ROBOT_EMAIL, robotWhat, robotMay } from '../../supabase/functions/api/lib/robot.js';
import { canRead, read } from '../../supabase/functions/api/lib/reads.js';
import { saDay } from '../../supabase/functions/api/lib/rules.js';
import { flagsFor, flagCard, flagsHtml, flagOn, monthHtml, monthChoices } from '../../web/admin/claudeflags.js';

const SID = 'demo', S = `societies/${SID}`, DAY = 864e5, t = (s) => new Date(s);
const NOW = Date.parse('2026-12-25T10:00:00Z');
const KEY = 'L0123456789abcdef', KEY2 = 'Lfedcba9876543210';
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' } }, data: { sid: SID, ...data } });
const member = (data) => ({ auth: { uid: 'm', token: { role: 'member', sid: SID, bp: 'BP-0001' } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const clean = (x) => { const c = F.cleanFlag(x); assert.ok(!c.error, c.error); return c; };
let docs;
const logs = (action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);

/** A death report C-0001 for a person on BP-0001's list, read by Claude with a different date of death. */
function world(extra = {}) {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true, bp: 'BP-0009' }),
    [`${S}/admins/a@test.local`]: adm('a'), [`${S}/admins/c@test.local`]: adm('c', { bp: 'BP-0001' }),
    [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0001', n: 'Made', s: 'Upname' }, { bp: 'BP-0002', n: 'Other', s: 'Person' }] },
    [`${S}/calls/L-0003`]: { id: 'L-0003', open: true, amount: 75, person: 'Invented', openedAt: t('2026-12-18'), due: t('2026-12-23') },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Upname', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' }, credit: 0, calls: {},
      onHold: { since: t('2026-12-24'), callId: 'L-0003' },
      family: [{ id: 'p1', name: 'Pretend Upname', relationship: 'Son', addedAt: t('2026-11-20') }, { id: 'p2', name: 'Young Upname', relationship: 'Mother', born: '2020-03-01', addedAt: t('2026-10-02') }] },
    [`${S}/members/BP-0009`]: { bp: 'BP-0009', name: 'Own', surname: 'Er', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' }, calls: { 'L-0003': 'paid' }, family: [] },
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', personId: 'p1', person: 'Pretend Upname', status: 'pending', dateOfDeath: '2026-12-10', receivedAt: t('2026-12-12'),
      file: 'societies/demo/requests/C-0001/cert.jpg', certHash: 'h1', robotRead: { dateOfDeath: '2026-12-01', names: 'Pretend', surname: 'Upname', confidence: 'high' } },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-24', desc: 'PAYMENT RECEIVED BP0001', in: 75, out: 0, fee: 0, bal: 1075 },
    ...extra,
  };
  env.db = memDb(docs);
}

/* ---------------- the rules, one by one (pure) ---------------- */

test('what Claude sends is checked: a kind, its reason and what it is about; no words of its own are kept', () => {
  assert.match(F.cleanFlag({ kind: 'approve' }).error, /Unknown kind of flag/);
  assert.match(F.cleanFlag({ kind: 'cert', no: 'C-0001' }).error, /needs "why"/);
  assert.match(F.cleanFlag({ kind: 'cert', why: 'date', no: 'P-0001' }).error, /support request/);
  assert.deepStrictEqual(clean({ kind: 'cert', why: 'date', no: 'c-0001', reason: 'a name here' }), { kind: 'cert', why: 'date', target: { no: 'C-0001' } });
  assert.deepStrictEqual(clean({ kind: 'paid', bp: 'BP-0001', lineKey: KEY }), { kind: 'paid', why: 'line', target: { bp: 'BP-0001', lineKey: KEY } });
  assert.match(F.cleanFlag({ kind: 'paid', bp: 'BP-0001', lineKey: '0821234567' }).error, /lineKey/);
  assert.match(F.cleanFlag({ kind: 'family', why: 'soon', bp: 'BP-0001', personId: 'p1' }).error, /death report/);
  assert.deepStrictEqual(clean({ kind: 'payout', no: 'C-0001', part: 2 }).target, { no: 'C-0001', part: 2 });
  assert.deepStrictEqual(clean({ kind: 'doubles', pair: 'P-0102+P-0101' }).target, { pair: 'P-0101+P-0102' });
  assert.match(F.cleanFlag({ kind: 'doubles', pair: 'P-0101+P-0101' }).error, /two payment numbers/);
  // One open flag for the same thing: the kind, the reason and the target.
  assert.strictEqual(F.flagKey(clean({ kind: 'cert', why: 'date', no: 'C-0001' })), 'cert:date:C-0001');
  assert.notStrictEqual(F.flagKey(clean({ kind: 'cert', why: 'date', no: 'C-0001' })), F.flagKey(clean({ kind: 'cert', why: 'unreadable', no: 'C-0001' })));
});

test('cert: the date of death, the ID number, a read Claude could not make, the same file on another case; only while it is checked', () => {
  const tt = (why) => clean({ kind: 'cert', why, no: 'C-0001' });
  const r = { no: 'C-0001', bp: 'BP-0001', personId: 'p1', status: 'pending', dateOfDeath: '2026-12-10', robotRead: { dateOfDeath: '2026-12-01', confidence: 'high', names: 'X', surname: 'Y' } };
  assert.strictEqual(F.certRule(tt('date'), { r }).reason, 'The date of death read on the certificate (2026-12-01) is not the date on the report (2026-12-10).');
  assert.match(F.certRule(tt('date'), { r: { ...r, robotRead: { ...r.robotRead, dateOfDeath: '2026-12-10' } } }).stop, /agree/);
  assert.match(F.certRule(tt('date'), { r: { ...r, status: 'approved' } }).stop, /approved/);
  assert.match(F.certRule(tt('date'), { r: { ...r, robotRead: null } }).stop, /has not read/);
  // The ID number: a main member's ID on file, or a person on the list with one (stored hashes only, never the number).
  const main = { ...r, personId: 'main', robotRead: { ...r.robotRead, idLast4: '0087', idOnMember: 'different' } };
  assert.strictEqual(F.certRule(tt('id'), { r: main }).reason, "The ID number read on the certificate does not match the one on file (BP-0001's member record).");
  assert.ok(!/0087/.test(F.certRule(tt('id'), { r: main }).reason), 'no digits of the ID number in a flag');
  assert.match(F.certRule(tt('id'), { r: { ...main, robotRead: { ...main.robotRead, idOnMember: 'same' } } }).stop, /the one on file/);
  const listed = { ...r, robotRead: { ...r.robotRead, idLast4: '0087', idPep: 'aa' } };
  assert.match(F.certRule(tt('id'), { r: listed, person: { id: 'p1', idHash: 'bb' } }).reason, /family list/);
  assert.match(F.certRule(tt('id'), { r: listed, person: { id: 'p1' } }).stop, /no ID number on BP-0001's family list to compare/);
  // Unreadable: Claude said low, or read nothing.
  assert.match(F.certRule(tt('unreadable'), { r }).stop, /send "low"/);
  assert.strictEqual(F.certRule(tt('unreadable'), { r: { ...r, robotRead: { confidence: 'low', surname: 'Y' } } }).reason,
    'Claude could not read the certificate well (low confidence; not read: the first names, the date of death, the certificate number, the ID number). Check it by eye.');
  // The same file: another request's number, never the file.
  assert.strictEqual(F.certRule(tt('sameFile'), { r, same: ['C-0001', 'C-0007'] }).reason, 'The same certificate file is on C-0007.');
  assert.match(F.certRule(tt('sameFile'), { r, same: ['C-0001'] }).stop, /No other request/);
});

test('paid: on hold or owing, a line that names only them (BP number, or a name that fits one member), and nothing recorded from it', () => {
  const tt = clean({ kind: 'paid', bp: 'BP-0001', lineKey: KEY });
  const people = [{ bp: 'BP-0001', n: 'Made', s: 'Upname' }, { bp: 'BP-0002', n: 'Other', s: 'Person' }, { bp: 'BP-0003', n: 'Mary', s: 'Twin' }, { bp: 'BP-0004', n: 'Mpho', s: 'Twin' }];
  const m = { bp: 'BP-0001', status: 'active', onHold: { since: t('2026-12-24') } };
  const line = { key: KEY, d: '2026-12-24', desc: 'PAYMENT RECEIVED BP0001', in: 75 };
  const base = { m, line, people };
  assert.strictEqual(F.paidRule(tt, base).reason, 'Bank line 2026-12-24 R75 has their BP number in the reference, but nothing is recorded from it. BP-0001 is on hold.');
  assert.strictEqual(F.paidRule(tt, { ...base, m: { ...m, onHold: null }, owing: ['L-0003'] }).reason.endsWith('BP-0001 owes L-0003.'), true);
  assert.match(F.paidRule(tt, { ...base, m: { ...m, onHold: null } }).stop, /not on hold and owes nothing/);
  assert.match(F.paidRule(tt, { ...base, tie: 'tied to P-0101' }).stop, /already tied to P-0101/);
  assert.match(F.paidRule(tt, { ...base, waiting: [{ no: 'P-0102' }] }).stop, /waiting for a check \(P-0102\)/);
  assert.match(F.paidRule(tt, { ...base, recent: [{ no: 'P-0103', amount: 75, paidOn: '2026-12-22' }] }).stop, /P-0103 for about the same amount/);
  assert.match(F.paidRule(tt, { ...base, line: null }).stop, /not a line of a saved bank statement/);
  assert.match(F.paidRule(tt, { ...base, line: { ...line, park: { by: 'x' } } }).stop, /parked/);
  // Two BP numbers, or none and a name of two members: not this member alone.
  assert.match(F.paidRule(tt, { ...base, line: { ...line, desc: 'BP0001 BP0002' } }).stop, /does not point at BP-0001 alone/);
  const byName = F.paidRule(tt, { ...base, line: { ...line, desc: 'CASH DEPOSIT M UPNAME' } });
  assert.strictEqual(byName.reason, 'Bank line 2026-12-24 R75 has a name that fits only this member, but nothing is recorded from it. BP-0001 is on hold.');
  assert.ok(!/UPNAME|Upname|Made/.test(byName.reason), 'the line\'s words and the name are never in the reason');
  const twin = clean({ kind: 'paid', bp: 'BP-0003', lineKey: KEY });
  assert.match(F.paidRule(twin, { ...base, m: { ...m, bp: 'BP-0003' }, line: { ...line, desc: 'DEPOSIT M TWIN' } }).stop, /does not point at BP-0003 alone/);
});

test('family: added shortly before the death report, the same ID number on two members, a "parent" who is a child', () => {
  const m = { bp: 'BP-0001', family: [{ id: 'p1', relationship: 'Son', addedAt: t('2026-11-20'), idHash: 'x1' }, { id: 'p2', relationship: 'Mother', born: '2020-03-01' }, { id: 'p3', relationship: 'Gogo', born: '1950-01-01' }] };
  const r = { no: 'C-0001', bp: 'BP-0001', personId: 'p1', status: 'pending', receivedAt: t('2026-12-12') };
  const soon = clean({ kind: 'family', why: 'soon', bp: 'BP-0001', personId: 'p1', no: 'C-0001' });
  assert.strictEqual(F.familyRule(soon, { m, r }).reason, "Added to BP-0001's family list on 2026-11-20, 22 days before death report C-0001 was sent.");
  assert.match(F.familyRule(soon, { m, r: { ...r, receivedAt: t('2027-02-01') } }).stop, /more than 60/);
  assert.match(F.familyRule(soon, { m, r: { ...r, personId: 'p2' } }).stop, /not a death report about that person/);
  const same = clean({ kind: 'family', why: 'sameId', bp: 'BP-0001', personId: 'p1' });
  assert.strictEqual(F.familyRule(same, { m, sameId: ['BP-0002', 'BP-0001'] }).reason, "The same ID number is on BP-0002 too (a person on BP-0001's family list).");
  assert.deepStrictEqual(F.familyRule(same, { m, sameId: ['BP-0002', 'BP-0001'] }).bps, ['BP-0001', 'BP-0002'], 'every membership involved');
  assert.match(F.familyRule(same, { m, sameId: [] }).stop, /No other member/);
  const age = (id) => clean({ kind: 'family', why: 'age', bp: 'BP-0001', personId: id });
  assert.strictEqual(F.familyRule(age('p2'), { m, now: NOW }).reason, "Listed as a parent or an older relative on BP-0001's family list, but under 12 (age from the family list).");
  // A date of birth that is not a real day as YYYY-MM-DD: no age flag (never a guess).
  for (const born of ['2020-02-30', '01/03/2020', '2020-3-1', '2020-03-01T00:00', '2099-01-01', 'soon', 20200301]) {
    const bad = { ...m, family: [{ id: 'p2', relationship: 'Mother', born }] };
    assert.match(F.familyRule(age('p2'), { m: bad, now: NOW }).stop, /not a day the app can read/, String(born));
  }
  assert.deepStrictEqual([F.bornDay('2020-02-29', NOW), F.bornDay('2021-02-29', NOW), F.bornDay(' 1950-01-01 ', NOW)], ['2020-02-29', '', '1950-01-01']);
  assert.match(F.familyRule(age('p3'), { m, now: NOW }).stop, /fits the relationship/);
  assert.match(F.familyRule(age('p1'), { m, now: NOW }).stop, /not listed as a parent/);
  assert.match(F.familyRule(age('p9'), { m, now: NOW }).stop, /not on BP-0001's family list/);
  for (const w of ['Mother', 'step-father', 'Grandmother', 'gogo', 'Uncle', 'mother-in-law']) assert.ok(F.ELDER.test(w), w);
  for (const w of ['Son', 'Daughter', 'Grandchild', 'Nephew', 'Spouse']) assert.ok(!F.ELDER.test(w), w);
});

test('payout: a family payment or a part recorded as paid with no proof after 2 days', () => {
  const r = { no: 'C-0001', bp: 'BP-0001', status: 'approved', parts: [{ n: 1, amount: 2000, paidAt: t('2026-12-20T08:00:00Z'), proof: { file: 'x' } }, { n: 2, amount: 5000, paidAt: t('2026-12-21T08:00:00Z') }] };
  const part = (n) => clean({ kind: 'payout', no: 'C-0001', part: n });
  assert.strictEqual(F.payoutRule(part(2), { r, now: NOW }).reason, 'Part 2 of C-0001: R5,000 paid to the family on 2026-12-21, with no proof from the bank after 4 days.');
  assert.match(F.payoutRule(part(1), { r, now: NOW }).stop, /has its proof/);
  assert.match(F.payoutRule(part(3), { r, now: NOW }).stop, /not recorded as paid/);
  assert.match(F.payoutRule(part(2), { r, now: Date.parse('2026-12-22T09:00:00Z') }).stop, /less than 2 days ago/);
  const once = { no: 'C-0002', bp: 'BP-0002', status: 'paid', paidAmount: 15000, paidAt: t('2026-12-01') };
  assert.match(F.payoutRule(clean({ kind: 'payout', no: 'C-0002' }), { r: once, now: NOW }).reason, /^C-0002: R15,000 paid to the family on 2026-12-01/);
  assert.match(F.payoutRule(clean({ kind: 'payout', no: 'C-0002' }), { r: { ...once, payoutProof: { file: 'y' } }, now: NOW }).stop, /has its proof/);
});

test('doubles: kept as both real while the bank shows one line for the two', () => {
  const tt = clean({ kind: 'doubles', pair: 'P-0101+P-0102' });
  const check = { decision: 'both-real', bp: 'BP-0001' };
  const one = F.doublesRule(tt, { check, lines: [{ key: KEY, d: '2026-12-03', amount: 75 }, { key: KEY, d: '2026-12-03', amount: 75 }], pays: [{ no: 'P-0101', bp: 'BP-0001' }, { no: 'P-0102', bp: 'BP-0002' }] });
  assert.strictEqual(one.reason, 'P-0101 and P-0102 were kept as two real payments, but the bank shows one line for them (2026-12-03 R75). A second look, please.');
  assert.deepStrictEqual([one.bp, one.bps], ['BP-0001', ['BP-0001', 'BP-0002']], 'both payments\' memberships');
  // No BP number anywhere: refused (an admin could not tell whose it is, nor who may not dismiss it).
  assert.match(F.doublesRule(tt, { check: { decision: 'both-real' }, lines: [{ key: KEY }], pays: [{ no: 'P-0101' }] }).stop, /no BP number/);
  assert.match(F.doublesRule(tt, { check, lines: [{ key: KEY }, { key: KEY2 }] }).stop, /2 lines/);
  assert.match(F.doublesRule(tt, { check, lines: [] }).stop, /No bank line/);
  assert.match(F.doublesRule(tt, { check: { decision: 'undone' }, lines: [{ key: KEY }] }).stop, /not kept as both real/);
});

test('the caps: never two open flags for one thing; at most 50 made in a day; a dismiss needs a reason', () => {
  assert.strictEqual(F.CAP_DAY, 50);
  assert.strictEqual(F.addBlock('cert:date:C-0001', { open: {}, made: 49 }), '');
  assert.match(F.addBlock('cert:date:C-0001', { open: { 'cert:date:C-0001': 'F-0003' } }), /F-0003 is already open for the same thing/);
  assert.match(F.addBlock('cert:date:C-0002', { made: 50 }), /already made 50 flags today/);
  // Dismissed in the last 30 days: not flagged again.
  const dismissed = { 'cert:date:C-0001': NOW - 29 * DAY };
  assert.match(F.addBlock('cert:date:C-0001', { dismissed, now: NOW }), /dismissed a flag for the same thing on 2026-11-26: not flagged again for 30 days/);
  assert.strictEqual(F.addBlock('cert:date:C-0001', { dismissed: { 'cert:date:C-0001': NOW - 31 * DAY }, now: NOW }), '');
  assert.strictEqual(F.addBlock('cert:date:C-0002', { dismissed, now: NOW }), '');
  assert.strictEqual(F.REFUSED_DAY, 200);
  assert.match(F.dismissWhy(' ok ').error, /Say why/);
  assert.strictEqual(F.dismissWhy('Checked the certificate:  dates fine').why, 'Checked the certificate: dates fine');
  assert.match(F.dismissBlock({ id: 'F-0001', status: 'dismissed', dismissed: { by: 'Admin a' } }), /already dismissed by Admin a/);
});

/* ---------------- who may do what ---------------- */

test('Claude may add a flag and read them, never dismiss one; its calls are kept with kinds only', () => {
  assert.ok(ROBOT_ACTIONS.has('adminFlagAdd') && ROBOT_ACTIONS.has('adminClaudeFlags'));
  assert.ok(!robotMay('adminFlagDismiss'));
  assert.strictEqual(robotWhat('adminFlagAdd', { items: [{ kind: 'cert', no: 'C-0001' }, { kind: 'paid', bp: 'BP-0001' }] }), '2 flags: cert, paid');
  const viewCalls = src('supabase/functions/api/lib/app.js').match(/const VIEW_CALLS = new Set\(\[([^\]]*)\]\)/)[1];
  assert.ok(!/Flag/.test(viewCalls), 'never in a view as a member');
});

test('a flag never blocks anything: only adminclaudeflags.js reads or writes claudeFlags, and only it uses the rules', () => {
  const dir = new URL('../../supabase/functions/api/lib/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js') && !['adminclaudeflags.js', 'claudeflags.js', 'admin.js', 'reads.js'].includes(x))) {
    const s = readFileSync(new URL(f, dir), 'utf8');
    assert.ok(!/claudeFlags|from '\.\/(admin)?claudeflags\.js'/.test(s), `${f} must not read Claude's flags (a flag decides nothing)`);
  }
});

/* ---------------- the whole way, on the store ---------------- */

test('Claude leaves a flag; admins read it; members, limited admins and browsers never; Claude cannot dismiss; a full admin can', async () => {
  world();
  // A person never leaves a flag this way; Claude does.
  await assert.rejects(adminFlagAdd(as('a', { kind: 'cert', why: 'date', no: 'C-0001' })), /Only Claude leaves flags/);
  const r = await adminFlagAdd(robot({ items: [{ kind: 'cert', why: 'date', no: 'C-0001' }, { kind: 'cert', why: 'date', no: 'C-0001' }, { kind: 'cert', why: 'unreadable', no: 'C-0001' }, { kind: 'paid', bp: 'BP-0001', lineKey: KEY }] }));
  assert.deepStrictEqual(r.saved.map((x) => [x.id, x.kind]), [['F-0001', 'cert'], ['F-0002', 'paid']]);
  assert.match(r.refused[0].why, /F-0001 is already open for the same thing/);
  assert.match(r.refused[1].why, /Not flagged: Claude read C-0001's certificate/);
  const f1 = docs[`${S}/claudeFlags/F-0001`];
  assert.deepStrictEqual([f1.status, f1.bp, f1.target.no, f1.robot], ['open', 'BP-0001', 'C-0001', true]);
  assert.ok(!/Pretend|Upname|Made/.test(JSON.stringify(f1)), 'no name in a flag');
  assert.strictEqual(logs('Flagged by Claude').length, 2);
  // Read: full admins and Claude; the request's own and the member's own.
  assert.deepStrictEqual((await adminClaudeFlags(as('a', { no: 'C-0001' }))).flags.map((f) => f.id), ['F-0001']);
  assert.deepStrictEqual((await adminClaudeFlags(as('a', { bp: 'BP-0001' }))).flags.map((f) => f.id), ['F-0002', 'F-0001']);
  assert.deepStrictEqual((await adminClaudeFlags(robot({}))).today, { made: 2, cap: 50, refused: 2, refusedCap: 200 });
  // The activity log (limited admins and Claude read it): the flag, its kind and its numbers only, never the reason.
  assert.deepStrictEqual(logs('Flagged by Claude').map((l) => l.details).sort(),
    ['F-0001 Death certificate C-0001 BP-0001. A warning only: a full admin looks at it on its card', 'F-0002 May have paid BP-0001. A warning only: a full admin looks at it on its card'].sort());
  await assert.rejects(adminClaudeFlags(as('look', {})), /Only full admins/);
  await assert.rejects(adminClaudeFlags(member({})), /sign in/i);
  // Browsers never read them: not a member, not even a full admin or Claude.
  for (const tok of [{ role: 'member', sid: SID, bp: 'BP-0001' }, { email: 'a@test.local', email_verified: true }, { robot: true, email: ROBOT_EMAIL }]) {
    assert.strictEqual(await canRead(tok, `${S}/claudeFlags/F-0001`, f1), false);
    await assert.rejects(read(tok, { parent: `${S}/claudeFlags` }), /insufficient permissions/);
  }
  // Dismiss: never Claude, never a limited admin, never about one's own membership, always with why.
  await assert.rejects(adminFlagDismiss(robot({ id: 'F-0001', why: 'not needed' })), /Claude \(the robot\) cannot do this/);
  await assert.rejects(adminFlagDismiss(as('look', { id: 'F-0001', why: 'not needed' })), /Only full admins/);
  await assert.rejects(adminFlagDismiss(as('c', { id: 'F-0001', why: 'not needed' })), /BP-0001 is your own membership/);
  await assert.rejects(adminFlagDismiss(as('a', { id: 'F-0001', why: '' })), /Say why/);
  await adminFlagDismiss(as('a', { id: 'F-0001', why: 'Phoned: the report had a typing slip' }));
  assert.deepStrictEqual([docs[`${S}/claudeFlags/F-0001`].status, docs[`${S}/claudeFlags/F-0001`].dismissed.by], ['dismissed', 'Admin a']);
  assert.strictEqual(logs("Claude's flag dismissed")[0].details, 'F-0001 Death certificate C-0001 BP-0001. Why it was dismissed is on the flag');
  assert.strictEqual(docs[`${S}/claudeFlags/F-0001`].dismissed.why, 'Phoned: the report had a typing slip', 'why stays on the flag');
  await assert.rejects(adminFlagDismiss(as('a', { id: 'F-0001', why: 'again' })), /already dismissed by Admin a/);
  // Claude never reads an admin's words; the admins see who and why.
  const forRobot = (await adminClaudeFlags(robot({ dismissed: true }))).flags.find((f) => f.id === 'F-0001');
  assert.deepStrictEqual(forRobot.dismissed.why, undefined);
  assert.strictEqual((await adminClaudeFlags(as('a', { dismissed: true }))).flags.find((f) => f.id === 'F-0001').dismissed.why, 'Phoned: the report had a typing slip');
  assert.deepStrictEqual((await adminClaudeFlags(as('a', {}))).flags.map((f) => f.id), ['F-0002'], 'open ones only by default');
  // Once dismissed, the same thing is not flagged again for 30 days; after that it may be (a new flag, a new number).
  assert.match((await adminFlagAdd(robot({ kind: 'cert', why: 'date', no: 'C-0001' }))).refused[0].why, /An admin dismissed a flag for the same thing on .*: not flagged again for 30 days/);
  docs[`${S}/private/claudeFlags`].dismissed['cert:date:C-0001'] -= 31 * DAY;
  assert.deepStrictEqual((await adminFlagAdd(robot({ kind: 'cert', why: 'date', no: 'C-0001' }))).saved.map((x) => x.id), ['F-0003']);
  assert.deepStrictEqual(docs[`${S}/private/claudeFlags`].dismissed, {}, 'old dismissals are dropped');
  // The flag changed nothing on the request or the member.
  assert.strictEqual(docs[`${S}/requests/C-0001`].status, 'pending');
  assert.ok(!('flags' in docs[`${S}/requests/C-0001`]) && !('claudeFlags' in docs[`${S}/members/BP-0001`]));
});

test('at most 50 flags made by Claude in a South African day, checked in the save', async () => {
  world({ [`${S}/private/claudeFlags`]: { open: {}, days: { [saDay(Date.now())]: 50 } } });
  const r = await adminFlagAdd(robot({ kind: 'cert', why: 'date', no: 'C-0001' }));
  assert.deepStrictEqual(r.saved, []);
  assert.match(r.refused[0].why, /already made 50 flags today/);
  docs[`${S}/private/claudeFlags`].days = { '2026-01-01': 50 };
  assert.strictEqual((await adminFlagAdd(robot({ kind: 'cert', why: 'date', no: 'C-0001' }))).saved.length, 1, 'yesterday\'s count does not count');
  await assert.rejects(adminFlagAdd(robot({ items: Array.from({ length: 51 }, () => ({ kind: 'cert', why: 'date', no: 'C-0001' })) })), /At most 50 flags in one call/);
});

test('at most 200 refused a day: past that, nothing is read for a flag; the count is kept with the flags', async () => {
  const today = saDay(Date.now());
  world({ [`${S}/private/claudeFlags`]: { open: {}, days: {}, refused: { [today]: 199, '2026-01-01': 9 } } });
  const r = await adminFlagAdd(robot({ items: [{ kind: 'cert', why: 'unreadable', no: 'C-0001' }, { kind: 'cert', why: 'date', no: 'C-0001' }, { kind: 'nonsense' }] }));
  assert.deepStrictEqual(r.saved, []);
  assert.match(r.refused[0].why, /Not flagged/);
  for (const x of r.refused.slice(1)) assert.match(x.why, /200 flags were already refused today: try again tomorrow/);
  assert.deepStrictEqual(docs[`${S}/private/claudeFlags`].refused, { [today]: 200 }, 'counted, and only the last 7 days kept');
  assert.strictEqual(docs[`${S}/claudeFlags/F-0001`], undefined);
});

test('one call reads every member at most once (the same ID number on two people), and both memberships keep the flag from their admins', async () => {
  world({
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Other', surname: 'Person', status: 'active', idHash: 'x1', family: [{ id: 'q1', relationship: 'Son', idHash: 'x2' }] },
    [`${S}/admins/d@test.local`]: adm('d', { bp: 'BP-0002' }),
  });
  docs[`${S}/members/BP-0001`].family = [{ id: 'p1', relationship: 'Son', idHash: 'x1' }, { id: 'p3', relationship: 'Daughter', idHash: 'x2' }];
  const base = env.db;
  let scans = 0;
  env.db = { ...base, collection: (p) => { if (p === `${S}/members`) scans += 1; return base.collection(p); } };
  const r = await adminFlagAdd(robot({ items: [{ kind: 'family', why: 'sameId', bp: 'BP-0001', personId: 'p1' }, { kind: 'family', why: 'sameId', bp: 'BP-0001', personId: 'p3' }] }));
  env.db = base;
  assert.deepStrictEqual(r.saved.map((x) => x.id), ['F-0001', 'F-0002']);
  assert.strictEqual(scans, 1, 'members read once in one call');
  assert.deepStrictEqual(docs[`${S}/claudeFlags/F-0001`].bps, ['BP-0001', 'BP-0002']);
  // The other membership's admin cannot dismiss it either, and sees it on that member's page.
  await assert.rejects(adminFlagDismiss(as('d', { id: 'F-0001', why: 'Checked it' })), /BP-0002 is your own membership/);
  await assert.rejects(adminFlagDismiss(as('c', { id: 'F-0001', why: 'Checked it' })), /BP-0001 is your own membership/);
  assert.deepStrictEqual((await adminClaudeFlags(as('a', { bp: 'BP-0002' }))).flags.map((f) => f.id), ['F-0002', 'F-0001']);
  await adminFlagDismiss(as('a', { id: 'F-0001', why: 'Checked it' }));
});

test('each kind through the store: a family addition, a payout with no proof, a pair kept as both real on one line', async () => {
  world({
    [`${S}/requests/C-0002`]: { no: 'C-0002', bp: 'BP-0001', personId: 'p1', status: 'approved', receivedAt: t('2026-12-12'), parts: [{ n: 1, amount: 2000, paidAt: t('2026-12-20') }] },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 75, status: 'confirmed', paidOn: '2026-12-03' },
    [`${S}/payments/P-0102`]: { no: 'P-0102', bp: 'BP-0002', amount: 75, status: 'confirmed', paidOn: '2026-12-03' },
    [`${S}/admins/d@test.local`]: adm('d', { bp: 'BP-0002' }),
    [`${S}/doubleChecks/P-0101+P-0102`]: { key: 'P-0101+P-0102', pair: ['P-0101', 'P-0102'], bp: 'BP-0001', decision: 'both-real' },
    [`${S}/statementLines/${KEY2}`]: { key: KEY2, d: '2026-12-03', amount: 75, payNos: ['P-0101', 'P-0102'] },
  });
  const r = await adminFlagAdd(robot({ items: [
    { kind: 'family', why: 'soon', bp: 'BP-0001', personId: 'p1', no: 'C-0001' }, { kind: 'family', why: 'age', bp: 'BP-0001', personId: 'p2' },
    { kind: 'payout', no: 'C-0002', part: 1 }, { kind: 'doubles', pair: 'P-0101+P-0102' },
    { kind: 'paid', bp: 'BP-0009', lineKey: KEY }, // paid and on no hold: nothing to flag
  ] }));
  assert.deepStrictEqual(r.saved.map((x) => x.kind), ['family', 'family', 'payout', 'doubles']);
  assert.match(r.refused[0].why, /BP-0009 is not on hold and owes nothing/);
  assert.strictEqual(docs[`${S}/claudeFlags/F-0003`].target.no, 'C-0002');
  // The doubles flag: both payments' memberships; the admin of either one cannot dismiss it.
  assert.deepStrictEqual(docs[`${S}/claudeFlags/F-0004`].bps, ['BP-0001', 'BP-0002']);
  await assert.rejects(adminFlagDismiss(as('d', { id: 'F-0004', why: 'Checked it' })), /BP-0002 is your own membership/);
  // The paid line once it is tied: nothing to flag.
  docs[`${S}/statementLines/${KEY}`] = { key: KEY, payNos: ['P-0101'] };
  assert.match((await adminFlagAdd(robot({ kind: 'paid', bp: 'BP-0001', lineKey: KEY }))).refused[0].why, /already tied to P-0101/);
});

/* ---------------- the month, and the admin page's pure parts ---------------- */

test("the month in numbers: flags, suggestions and proposals, counts and rands only", async () => {
  const n = F.monthNumbers({ month: '2026-12', now: NOW,
    flags: [{ kind: 'cert', status: 'open', createdAt: t('2026-12-03') }, { kind: 'paid', status: 'dismissed', createdAt: t('2026-11-30'), dismissed: { at: t('2026-12-02') } }],
    payments: [{ no: 'P-1', amount: 75, status: 'undone', undoneAt: t('2026-12-05'), robotUndo: { robot: true, at: t('2026-12-04') } },
      { no: 'P-2', topUpSuggestDone: { at: t('2026-12-06'), asked: 'P-3', askedAt: t('2026-12-07'), diff: 15 } }, { no: 'P-4', topUpSuggest: { at: t('2026-11-06') } }],
    proposals: [{ kind: 'setAmount', createdAt: t('2026-12-01'), status: 'confirmed', confirmed: { at: t('2026-12-02') }, change: { diff: -75 } }, { kind: 'putBack', status: 'confirmed', confirmed: { at: t('2026-12-09') } }] });
  assert.deepStrictEqual(n.flags, { raised: 1, dismissed: 1, open: 1, byKind: { cert: { raised: 1, dismissed: 0 }, paid: { raised: 0, dismissed: 1 }, family: { raised: 0, dismissed: 0 }, payout: { raised: 0, dismissed: 0 }, doubles: { raised: 0, dismissed: 0 } } });
  assert.deepStrictEqual(n.suggestions, { topUps: { sent: 1, accepted: 1, dismissed: 0, amount: 15 }, undos: { sent: 1, accepted: 1, dismissed: 0, amount: 75 } });
  assert.deepStrictEqual(n.proposals, { made: 1, confirmed: 1, amount: 75, asked: 0, rejected: 0, putBack: 1, expired: 0 });
  assert.ok(!/P-1|P-2|BP-/.test(JSON.stringify(n)), 'no payment or member in the numbers');
  assert.strictEqual(F.monthOf('2026-13'), '');
  // Through the store, for an admin and for Claude.
  world();
  await adminFlagAdd(robot({ kind: 'cert', why: 'date', no: 'C-0001' }));
  const m = await adminClaudeFlags(robot({ op: 'month', month: saDay(Date.now()).slice(0, 7) }));
  assert.strictEqual(m.flags.raised, 1);
  await assert.rejects(adminClaudeFlags(as('a', { op: 'month', month: 'December' })), /YYYY-MM/);
  const html = monthHtml(m);
  assert.match(html, /Flags raised<\/span><b>1</);
  assert.strictEqual(monthChoices(NOW)[0], '2026-12');
  assert.deepStrictEqual(monthChoices(Date.parse('2026-01-15T00:00:00Z')).slice(1), ['2025-12', '2025-11']);
});

test('the admin cards: "Flagged by Claude", the reason, what it is about; each list shows only its own kinds', () => {
  const list = [{ id: 'F-0001', kind: 'cert', label: 'Death certificate', bp: 'BP-0001', target: { no: 'C-0001' }, reason: 'The date … differs.', status: 'open', createdAt: NOW },
    { id: 'F-0002', kind: 'paid', label: 'May have paid', bp: 'BP-0001', target: { bp: 'BP-0001', lineKey: KEY }, reason: 'Bank line …', status: 'open' },
    { id: 'F-0003', kind: 'doubles', label: 'Possible doubles', bp: 'BP-0002', target: { pair: 'P-0101+P-0102' }, reason: 'One line.', status: 'open' },
    { id: 'F-0004', kind: 'cert', label: 'Death certificate', bp: 'BP-0001', target: { no: 'C-0002' }, reason: 'x', status: 'dismissed', dismissed: { by: 'Admin a', why: 'fine' } }];
  assert.deepStrictEqual(flagsFor(list, { place: 'requests' }).map((f) => f.id), ['F-0001']);
  assert.deepStrictEqual(flagsFor(list, { place: 'doubles' }).map((f) => f.id), ['F-0003']);
  assert.deepStrictEqual(flagsFor(list, { bp: 'BP-0001' }).map((f) => f.id), ['F-0001', 'F-0002']);
  assert.strictEqual(flagOn(list[1]), 'BP-0001');
  const card = flagCard(list[0]);
  assert.match(card, /Flagged by Claude/);
  assert.match(card, /The date … differs\./);
  assert.match(card, /data-cfdismiss="F-0001"/);
  assert.match(card, /stops nothing and decides nothing/);
  assert.doesNotMatch(flagCard(list[3]), /data-cfdismiss/);
  assert.match(flagCard(list[3]), /Dismissed by Admin a: fine/);
  assert.match(flagsHtml(list.slice(0, 2)), /Flagged by Claude \(2\)/);
  assert.strictEqual(flagsHtml([]), '');
  // Admin pages only: the member site never has Claude's flags.
  for (const f of readdirSync(new URL('../../web/member/', import.meta.url)).filter((x) => x.endsWith('.js'))) assert.ok(!/adminClaudeFlags|Flagged by Claude|claudeFlags/.test(src(`web/member/${f}`)), f);
});
