// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The next of kin takes over when the main member dies (kin.js): two different full admins, never their own family, every reason it
// waits, what changes and what must not, who can sign in, the dates, and putting it back. In-memory store; all data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as waiting from '../../supabase/functions/api/lib/waiting.js';
import { adminKin, kinBlocks, undoBlock } from '../../supabase/functions/api/lib/kin.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { fileDeathRequest } from '../../supabase/functions/api/lib/member.js';
import { adminUpdateRequest } from '../../supabase/functions/api/lib/admincalls.js';
import { adminPayoutPrepare } from '../../supabase/functions/api/lib/payout.js';
import { read } from '../../supabase/functions/api/lib/reads.js';

const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const admin = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (n, data) => ({ auth: { uid: n, token: { email: `${n}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const kinOf = () => ({ id: 'k1', name: 'Nomsa Thandi Madeup', role: 'next-of-kin', relationship: 'Spouse', cell: '0720000003', addedAt: ago(150) });
const mainMember = () => ({ bp: 'BP-0001', name: 'Sipho', surname: 'Madeup', cell: '0710000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid', paidAt: ago(199) }, cv: 2,
  popia: { version: '1', acceptedAt: ago(100) }, rules: { version: '3' }, idHash: 'late-hash', idLast4: '1234', idBy: 'Member', calls: { 'L-0001': 'paid', 'L-0002': 'due' }, credit: 40, creditLog: [{ n: 40 }], onHold: true, holds: [{ from: day(20) }], arrears: 75,
  mainRequestNo: 'C-0001', mainDeceasedAt: day(9), family: [kinOf(), { id: 'd1', name: 'Zola Madeup', role: 'dependent', relationship: 'Child', addedAt: ago(150) }], removed: [] });
let docs;
test.beforeEach(() => {
  docs = {
    [S]: { levy: 75, payout: 15000, waitFrom: day(120) },
    [`${S}/admins/one@test.local`]: admin('one'), [`${S}/admins/two@test.local`]: admin('two'), [`${S}/admins/view@test.local`]: admin('view', { role: 'limited' }),
    [`${S}/admins/kid@test.local`]: admin('kid', { bp: 'BP-0001' }),
    [`${S}/members/BP-0001`]: mainMember(),
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Other', surname: 'Person', cell: '0710000009', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, family: [] },
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', member: 'Sipho Madeup', personId: 'main', person: 'Sipho Madeup', status: 'approved', callId: 'L-0002', dateOfDeath: day(9), claimantCell: '0720000003' },
    [`${S}/calls/L-0002`]: { id: 'L-0002', bp: 'BP-0001', main: true, amount: 75, open: true, openedAt: ago(5), due: ago(-3) },
    [`${S}/boosts/L-0002`]: { id: 'L-0002', from: { 'BP-0002': 20 } },
    [`${S}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 75, status: 'to-check' },
    [`${S}/private/codes/members/BP-0001`]: { hash: 'old' }, [`${S}/private/links/members/BP-0001`]: { hash: 'old' },
    [`${S}/private/buddy/members/BP-0001`]: { hash: 'b1' }, [`${S}/private/buddy/links/b1`]: { bp: 'BP-0001' },
    [`${S}/pledges/BP-0001`]: { bp: 'BP-0001', choice: 'finish' }, [`${S}/codeRequests/BP-0001`]: { bp: 'BP-0001', status: 'waiting' },
  };
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {}, remove: async () => {} };
});
const mem = () => docs[`${S}/members/BP-0001`];
const see = (n = 'one') => adminKin(as(n, { op: 'see', bp: 'BP-0001' }));
const ask = (n = 'one', more = {}) => adminKin(as(n, { op: 'ask', bp: 'BP-0001', personId: 'k1', agreed: true, reason: 'The family asked', ...more }));
const ok = (n, no) => adminFixDecide(as(n, { no, decision: 'confirmed' }));
const undo = (n = 'one') => adminKin(as(n, { op: 'undo', bp: 'BP-0001', reason: 'The wrong person was chosen' }));
const untouched = () => structuredClone(['requests/C-0001', 'calls/L-0002', 'boosts/L-0002', 'payments/P-0001', 'members/BP-0002'].map((p) => docs[`${S}/${p}`]));

test('two different full admins, never their own family; nothing changes before the second one', async () => {
  const before = structuredClone(mem());
  await assert.rejects(ask('view'), /full/i);
  await assert.rejects(ask('kid'), /own/i);
  await assert.rejects(ask('one', { agreed: false }), /tick that they agree/);
  await assert.rejects(ask('one', { personId: 'd1' }), /next of kin on the list changed/);
  await assert.rejects(ask('one', { reason: '' }), /Say why/);
  const r = await ask();
  assert.deepStrictEqual(mem(), before);
  assert.strictEqual((await see()).asked, r.no);
  assert.doesNotMatch(docs[`${S}/fixes/${r.no}`].summary, /Nomsa|Sipho/, 'numbers only');
  await assert.rejects(ok('one', r.no), /You asked for this yourself/);
  await assert.rejects(ok('kid', r.no), /own/i);
  assert.deepStrictEqual(mem(), before);
  await ok('two', r.no);
  assert.strictEqual(mem().name, 'Nomsa Thandi');
});

test('the same BP number, dates, fee, money and holds; the open request, contribution, extra help and payments do not change', async () => {
  const was = structuredClone(mem()), others = untouched();
  await ok('two', (await ask()).no);
  const m = mem();
  for (const f of ['bp', 'status', 'joinedAt', 'regFee', 'calls', 'credit', 'creditLog', 'onHold', 'holds', 'arrears', 'removed']) assert.deepStrictEqual(m[f], was[f], f);
  assert.deepStrictEqual(untouched(), others);
  assert.deepStrictEqual([m.name, m.surname, m.cell], ['Nomsa Thandi', 'Madeup', '0720000003']);
  assert.deepStrictEqual(m.family.map((p) => p.id), ['d1']);
  for (const f of ['idHash', 'idLast4', 'idBy', 'popia', 'rules', 'mainRequestNo', 'mainDeceasedAt']) assert.ok(!(f in m), `${f} was the late member's`);
  const p = m.pastMain[0];
  assert.deepStrictEqual([p.name, p.cell, p.mainRequestNo, p.mainDeceasedAt, p.idHash, p.kin.id], ['Sipho', '0710000001', 'C-0001', day(9), 'late-hash', 'k1']);
  assert.match(p.by, /Admin one, approved by Admin two/);
  assert.ok(Object.entries(docs).some(([k, d]) => k.includes('/log') && /took over/.test(JSON.stringify(d))), 'in the activity log');
});

test('nobody signs in with what was used before', async () => {
  await ok('two', (await ask()).no);
  assert.strictEqual(mem().cv, 3, 'every open session ends');
  for (const p of ['private/codes/members/BP-0001', 'private/links/members/BP-0001', 'private/buddy/links/b1']) assert.ok(!(`${S}/${p}` in docs), p);
  assert.strictEqual(docs[`${S}/private/buddy/members/BP-0001`].hash, '');
  assert.strictEqual(docs[`${S}/pledges/BP-0001`].choice, '');
  assert.strictEqual(docs[`${S}/codeRequests/BP-0001`].status, 'dismissed');
  assert.strictEqual(mem().resets.at(-1).byEmail, 'one@test.local');
});

test('what stops it, in words that say what to do', () => {
  const m = mainMember(), request = { no: 'C-0001', status: 'approved', callId: 'L-0002' };
  const why = (change = {}, near = {}) => kinBlocks({ ...m, ...change }, { request, ...near }).join(' ');
  const kin = (more) => ({ family: [{ ...kinOf(), ...more }] });
  assert.strictEqual(why(), '');
  assert.match(why({ status: 'left' }), /not active/);
  assert.match(why({ mainDeceasedAt: undefined }), /not approved yet/);
  assert.match(why({}, { request: { ...request, status: 'pending' } }), /not approved yet/);
  assert.match(why({}, { request: { ...request, callId: '' } }), /C-0001 waits in line/);
  assert.strictEqual(why({}, { request: { no: 'C-0001', status: 'paid' } }), '');
  assert.match(why({ family: [] }), /no next of kin on the family list/);
  assert.match(why(kin({ deceasedAt: day(2) })), /has passed away/);
  assert.match(why({}, { kinRequest: { status: 'pending' } }), /support request/);
  assert.strictEqual(why({}, { kinRequest: { status: 'rejected' } }), '');
  assert.match(why(kin({ name: 'Nomsa' })), /no surname/);
  assert.match(why(kin({ cell: '' })), /no cellphone number/);
  const y = Number(waiting.today().slice(0, 4)), rest = waiting.today().slice(4);
  assert.match(why(kin({ born: `${y - 17}${rest}` })), /younger than 18/);
  assert.strictEqual(why(kin({ born: `${y - 18}${rest === '-02-29' ? '-02-28' : rest}` })), '');
  assert.match(why({}, { cells: [{}] }), /cellphone change/);
  assert.match(why({}, { approvals: [{ personId: 'k1' }] }), /family change/);
  assert.strictEqual(why({}, { approvals: [{ personId: 'd1' }] }), '');
});

test('a next of kin with their own BP number: stop, unless marked as a different person or that member left', () => {
  const m = mainMember(), request = { no: 'C-0001', status: 'approved', callId: 'L-0002' };
  const why = (o, notSame = []) => kinBlocks(m, { request, notSame, members: [m, { bp: 'BP-0007', status: 'active', ...o }] }).join(' ');
  assert.match(why({ name: 'NOMSA  THANDI', surname: 'Madeup' }), /already the main member of BP-0007, and nobody can hold two BP numbers/);
  assert.match(why({ name: 'Nomsa', surname: 'Madeup', cell: '072 000 0003' }), /BP-0007/);
  assert.strictEqual(why({ name: 'Another', surname: 'Person', cell: '0720000003' }), '', 'a phone two people share is not one person');
  assert.strictEqual(why({ name: 'Nomsa Thandi', surname: 'Madeup' }, ['BP-0001:k1~BP-0007:main']), '');
  assert.strictEqual(why({ name: 'Nomsa Thandi', surname: 'Madeup', status: 'left' }), '');
});

test('everything is checked again at the approval', async () => {
  const r = await ask();
  mem().family[0].name = 'Someone Else';
  await assert.rejects(ok('two', r.no), /next of kin changed after this was asked/);
  mem().family = [];
  await assert.rejects(ok('two', r.no), /no next of kin/);
  assert.strictEqual(mem().name, 'Sipho');
  assert.strictEqual(docs[`${S}/fixes/${r.no}`].status, 'to-check');
});

test('the new main member waits from their own date, never the late member\'s; the list keeps its count', async () => {
  mem().family[0].addedAt = ago(10);
  mem().family[0].firstList = false;
  const used = waiting.newThisYear(mem(), docs[S].waitFrom), report = (d) => fileDeathRequest('demo', 'BP-0001', { personId: 'main', dateOfDeath: day(d), claimant: 'Zola Madeup', claimantCell: '0730000004', consent: true, file: { name: 'c.pdf', type: 'application/pdf', data: Buffer.from('%PDF-1.4 b').toString('base64') } }, 'Member');
  await ok('two', (await ask()).no);
  const e = waiting.mainEntry(mem());
  assert.deepStrictEqual([waiting.dayOf(e.addedAt), e.kin], [waiting.dayOf(ago(10)), true]);
  assert.strictEqual(waiting.newThisYear(mem(), docs[S].waitFrom), used, 'taking over gives no place back');
  mem().family = [];
  assert.strictEqual(waiting.firstListOf(mem()), false, 'an empty list now is not a first list');
  Object.assign(mem(), { popia: { version: '1' }, onHold: false, holds: [] });
  await assert.rejects(report(1), /New people are supported 30 days after they are added to a family list/);
  const r = rules.requestReview({ member: mem(), person: rules.mainAsPerson(mem()), dod: day(12), claimant: 'Zola Madeup', claimantCell: '0730000004', society: docs[S] });
  assert.match(r.stop.join(' '), /on or before the day this person was listed/);
});

test('an old main member, without the new fields, is read as before', () => {
  const m = { name: 'A', surname: 'B', joinedAt: ago(50) };
  assert.deepStrictEqual(waiting.mainEntry(m), { id: 'main', name: 'A B', role: 'Main member', relationship: '', addedAt: ago(50).getTime() - (ago(50).getTime() - waiting.mainEntry(m).addedAt) });
  assert.ok(!('kin' in waiting.mainEntry(m)) && !('tookOver' in rules.mainAsPerson(m)));
  assert.strictEqual(waiting.firstListOf({ family: [], removed: [] }), true);
});

test('put back: the late member\'s record and the list are as before, sign-ins end again, and the right person can take over', async () => {
  const was = structuredClone(mem()), others = untouched();
  await ok('two', (await ask()).no);
  docs[`${S}/private/codes/members/BP-0001`] = { hash: 'new' };
  mem().family[0].role = 'next-of-kin'; mem().family[0].cell = '0730000004';
  const u = await undo();
  await assert.rejects(ok('one', u.no), /You asked for this yourself/);
  await ok('two', u.no);
  const m = mem();
  for (const f of ['name', 'surname', 'cell', 'idHash', 'idLast4', 'popia', 'rules', 'mainRequestNo', 'mainDeceasedAt', 'joinedAt', 'calls', 'credit', 'holds']) assert.deepStrictEqual(m[f], was[f], f);
  assert.ok(!('pastMain' in m) && !('mainSince' in m));
  assert.ok(!(`${S}/private/codes/members/BP-0001` in docs));
  assert.strictEqual(m.cv, 4);
  const back = m.family.find((p) => p.id === 'k1');
  assert.deepStrictEqual([back.role, back.name, back.addedAt], ['dependent', was.family[0].name, was.family[0].addedAt], 'one next of kin at a time, and their own date');
  assert.deepStrictEqual(untouched(), others);
  await ok('two', (await ask('one', { personId: 'd1' })).no);
  assert.strictEqual(`${mem().name} ${mem().surname}`, 'Zola Madeup');
});

test('what stops putting it back', async () => {
  assert.match(undoBlock(mem()), /Nobody took over/);
  await ok('two', (await ask()).no);
  const m = mem();
  assert.strictEqual(undoBlock(m), '');
  assert.match(undoBlock({ ...m, mainRequestNo: 'C-0009' }), /support request/);
  assert.match(undoBlock({ ...m, family: Array.from({ length: 14 }, (_, i) => ({ id: `x${i}`, name: `P${i} Q` })) }), /already has 14 people/);
  assert.match(undoBlock({ ...m, family: [{ id: 'z', name: 'Nomsa Thandi Madeup' }] }), /also on the family list now/);
});

test('the new main member never gets the late member\'s number, ID ending or who did it', async () => {
  await ok('two', (await ask()).no);
  const r = await read({ role: 'member', sid: 'demo', bp: 'BP-0001', cv: mem().cv, sub: 'demo_BP-0001' }, { path: `${S}/members/BP-0001` }), seen = JSON.stringify(r);
  assert.match(seen, /Nomsa Thandi/);
  assert.match(seen, /pastMain/, 'their own dates need it');
  assert.doesNotMatch(seen, /0710000001|late-hash|1234|Sipho|Admin (one|two)/);
});

test('a late member who was an admin is pointed out: that sign-in is not closed here', async () => {
  assert.strictEqual((await see()).wasAdmin, true);
  delete docs[`${S}/admins/kid@test.local`];
  assert.strictEqual((await see()).wasAdmin, false);
});

test('the main member\'s own death from the report to the payment, with the takeover in the middle', async () => {
  Object.assign(mem(), { onHold: null, holds: [], arrears: 0, calls: { 'L-0001': 'paid' } });
  for (const f of ['mainRequestNo', 'mainDeceasedAt']) delete mem()[f];
  for (const p of ['requests/C-0001', 'calls/L-0002', 'boosts/L-0002']) delete docs[`${S}/${p}`];
  docs[S].payoutApprovers = ['one', 'two'].map((n) => ({ email: `${n}@test.local`, name: n }));
  let n = 0;
  const report = () => fileDeathRequest('demo', 'BP-0001', { personId: 'main', dateOfDeath: day(1), claimant: 'Nomsa Madeup', claimantCell: '0720000003', consent: true, file: { name: 'c.pdf', type: 'application/pdf', data: Buffer.from(`%PDF-1.4 ${++n}`).toString('base64') } }, 'Member').then((r) => r.requestNo);
  const decide = (who, no, more = {}) => adminUpdateRequest(as(who, { no, status: 'approved', phoned: true, idKind: 'none', idNumber: '', certSurname: 'Madeup', certNames: 'Sipho', certNo: 'B7654321', reason: 'Checked with the family', sameChecked: true, ...more }));
  // Not accepted: the family can report it again, and nobody takes over on a report alone.
  const no1 = await report();
  await decide('one', no1, { status: 'rejected', reason: 'The certificate is not readable' });
  assert.ok(!mem().mainRequestNo && !mem().mainDeceasedAt);
  const no = await report();
  await assert.rejects(ask(), /not approved yet/);
  await decide('one', no);
  await assert.rejects(ask(), /not approved yet/, 'one of the two approvals is not enough');
  await decide('two', no);
  const req = () => docs[`${S}/requests/${no}`], callId = req().callId;
  assert.deepStrictEqual([req().status, mem().mainDeceasedAt, docs[`${S}/calls/${callId}`].main], ['approved', day(1), true]);
  const was = structuredClone([req(), docs[`${S}/calls/${callId}`]]);
  await ok('two', (await ask()).no);
  assert.deepStrictEqual([req(), docs[`${S}/calls/${callId}`]], was);
  assert.strictEqual(mem().pastMain[0].mainRequestNo, no);
  // Collection ends, and the family is paid as before: the request keeps its own names.
  mem().calls[callId] = 'paid'; docs[`${S}/members/BP-0002`].calls[callId] = 'paid';
  Object.assign(docs[`${S}/calls/${callId}`], { amount: 750, openedAt: ago(9), due: ago(4), open: false, closedAt: ago(1) });
  await adminPayoutPrepare(as('one', { no, amount: 1000, paidTo: 'Nomsa Madeup', account: 'FNB 62 0000 1111' }));
  assert.deepStrictEqual([req().payout.amount, req().member, req().person], [1000, 'Sipho Madeup', 'Sipho Madeup'], 'R1500 came in, R500 is held back');
});
