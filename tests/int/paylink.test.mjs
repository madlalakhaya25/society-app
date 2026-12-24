// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.81.0 (the owner, 24 Dec 2026), each member's own pay link, end to end through the real server: a full admin makes it, the member
// opens it with no code and sends one proof, which waits for a different admin's check as always; then the link is dead. A limited
// admin, a member and Claude cannot make one; a new link stops the old one, Stop stops it at once; every link that does not work gets
// the same words; one internet address gets 60 looks a day; the answer is never cached. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf, listDocs, API, ANON_KEY } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('paylink');
const S = `societies/${SID}`, tag = SID.slice(-6);
const E = { a: `pa-${tag}@test.local`, b: `pb-${tag}@test.local`, l: `pl-${tag}@test.local`, s: `ps-${tag}@test.local` };
const DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY);
const today = new Date(NOW + 2 * 36e5).toISOString().slice(0, 10);
const NO_LINK = 'This link does not work any more. Please ask an admin for a new one.';
const A = client(), B = client(), L = client(), R = client(), M = client(), nobody = client();
let ipN = 0;
// Each look from its own made-up address, unless a test says otherwise (the limit for one address is tested on its own).
const from = (ip) => ({ 'cf-connecting-ip': ip || `198.51.100.${++ipN}` });
const look = (token, ip) => nobody.call('payLinkInfo', { sid: SID, token }, from(ip));
const member = (n, extra = {}) => ({ bp: `BP-000${n}`, name: `Invented${n} Person`, surname: 'Paylinktest', cell: `082555100${n}`, status: 'active', joinedAt: ago(100),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, rules: { version: '2026-11-01' }, calls: {}, credit: 0, family: [{ id: 'f1', name: 'Made Up Granny', role: 'dependant' }], ...extra });

test.before(async () => {
  await seed({
    [S]: { name: 'Pay Link Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', rulesVersion: '2026-11-01', memberUrl: 'https://members.example.com', owners: [E.s],
      bank: { bank: 'Test Bank', accountNumber: '000', note: 'made-up note for admins only' } }, // the page gets the bank details only
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super S', role: 'full', super: true },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Made Up One', amount: 75, openedAt: ago(15), due: ago(10) },
    [`${S}/members/BP-0001`]: member(1, { onHold: { since: ago(9), callId: 'L-0001' } }),
    [`${S}/members/BP-0002`]: member(2),
    [`${S}/members/BP-0003`]: member(3, { calls: { 'L-0001': 'paid' } }), // owes nothing
    [`${S}/private/codes/members/BP-0002`]: { hash: await codeHash(SID, 'BP-0002', '2468') },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(B, E.b); await signIn(L, E.l); await signIn(client(), E.s); // the super admin Claude works for
  R.asRobot(LOCAL_TEST_KEY);
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: '0825551002', code: '2468' })).token);
});

const make = async (bp = 'BP-0001') => { const r = await A.call('adminPayLink', { sid: SID, op: 'make', bp }); return { ...r, token: r.url.split('?pay=')[1] }; };

test('a full admin makes it; the member sees only first name, BP number, amount, bank details and the end date; only a hash is kept', async () => {
  const { url, token, until } = await make();
  assert.match(url, /^https:\/\/members\.example\.com\/\?pay=[a-z0-9]{32}$/);
  assert.deepStrictEqual(await look(token), { name: 'Invented1', bp: 'BP-0001', amount: 75, bank: { bank: 'Test Bank', accountNumber: '000' }, until });
  const kept = await listDocs(`${S}/private/paylink/links`);
  assert.strictEqual(kept.length, 1); assert.ok(!JSON.stringify(kept).includes(token));
  const log = (await listDocs(`${S}/log`)).find((l) => l.action === 'Made a pay link');
  assert.ok(log && log.admin === 'Admin A' && /^BP-0001: works 14 days/.test(log.details) && !log.details.includes(token));
});

test('one proof, as the member\'s own payment waiting for a check by a different admin; then the link is dead', async () => {
  const { token } = await make();
  const { payNo } = await nobody.call('payLinkPay', { sid: SID, token, rid: `pl${Date.now()}aaaa`, amount: 75, paidOn: today, file: freshPdf(), bp: 'BP-0002' }, from());
  const p = await readDoc(`${S}/payments/${payNo}`);
  assert.deepStrictEqual([p.bp, p.status, p.plan.paid], ['BP-0001', 'to-check', ['L-0001']]);
  assert.match(p.checks, /own pay link/);
  assert.ok((await readDoc(`${S}/members/BP-0001`)).onHold, 'a proof never ends a hold before it is checked');
  assert.strictEqual(await errOf(look(token)), NO_LINK);
  assert.strictEqual(await errOf(nobody.call('payLinkPay', { sid: SID, token, amount: 75, paidOn: today, file: freshPdf() }, from())), NO_LINK);
  // 2.81.0, the security review: the admin who made the link could have sent this proof, so they never confirm it; another admin does.
  assert.deepStrictEqual(p.payLinkBy, { by: 'Admin A', byEmail: E.a });
  assert.strictEqual(await errOf(A.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' })), "You made this member's pay link, so a different admin must confirm the payment sent with it.");
  assert.strictEqual((await readDoc(`${S}/payments/${payNo}`)).status, 'to-check');
  await B.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
  assert.strictEqual((await readDoc(`${S}/payments/${payNo}`)).status, 'confirmed');
});

test('only full admins: never a limited admin, a member or Claude', async () => {
  assert.match(await errOf(L.call('adminPayLink', { sid: SID, op: 'make', bp: 'BP-0002' })), /Only full admins/);
  assert.match(await errOf(M.call('adminPayLink', { sid: SID, op: 'make', bp: 'BP-0002' })), /sign in with your Google/);
  assert.match(await errOf(R.call('adminPayLink', { sid: SID, op: 'make', bp: 'BP-0002' })), /Claude \(the robot\) cannot do this/);
  assert.match(await errOf(nobody.call('adminPayLink', { sid: SID, op: 'make', bp: 'BP-0002' })), /sign in with your Google/);
  assert.match(await errOf(A.call('adminPayLink', { sid: SID, op: 'make', bp: 'BP-0003' })), /owes nothing right now/);
});

test('a file that is not what its type says is refused, and the link still works', async () => {
  const { token } = await make('BP-0002');
  assert.strictEqual(await errOf(nobody.call('payLinkPay', { sid: SID, token, amount: 75, paidOn: today, file: { type: 'application/pdf', data: Buffer.from('<html>made up</html>').toString('base64') } }, from())), 'Please use a photo or a PDF file.');
  assert.strictEqual((await look(token)).bp, 'BP-0002');
  await A.call('adminPayLink', { sid: SID, op: 'stop', bp: 'BP-0002' });
});

test('a new link stops the old one, Stop stops it at once, and every link that does not work reads the same', async () => {
  const a = await A.call('adminPayLink', { sid: SID, op: 'make', bp: 'BP-0002' }), b = await B.call('adminPayLink', { sid: SID, op: 'make', bp: 'BP-0002' });
  const ta = a.url.split('?pay=')[1], tb = b.url.split('?pay=')[1];
  assert.strictEqual(await errOf(look(ta)), NO_LINK);
  assert.strictEqual((await look(tb)).bp, 'BP-0002');
  assert.deepStrictEqual(await A.call('adminPayLink', { sid: SID, op: 'stop', bp: 'BP-0002' }), { stopped: true });
  assert.strictEqual(await errOf(look(tb)), NO_LINK);
  for (const t of ['', 'abc', 'a'.repeat(32), tb.slice(0, 31) + (tb[31] === 'a' ? 'b' : 'a')]) assert.strictEqual(await errOf(look(t)), NO_LINK);
  assert.strictEqual(await errOf(nobody.call('payLinkInfo', { sid: 't-no-such-society', token: tb }, from())), NO_LINK);
});

test('a member who left: the same words', async () => {
  const { token } = await make('BP-0002');
  await seed({ [`${S}/members/BP-0002`]: member(2, { status: 'left' }) });
  assert.strictEqual(await errOf(look(token)), NO_LINK);
  await seed({ [`${S}/members/BP-0002`]: member(2) });
});

test('60 looks a day from one internet address; the reply is never cached', async () => {
  const { token } = await make('BP-0002'); // BP-0001's payment waits for nothing now: it was paid above
  for (let i = 0; i < 60; i++) await errOf(look('b'.repeat(32), '203.0.113.9'));
  assert.match(await errOf(look(token, '203.0.113.9')), /Too many tries today/);
  assert.strictEqual((await look(token, '203.0.113.10')).bp, 'BP-0002');
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: ANON_KEY, ...from() }, body: JSON.stringify({ fn: 'payLinkInfo', data: { sid: SID, token } }) });
  assert.strictEqual(r.headers.get('cache-control'), 'no-store');
  assert.strictEqual((await r.json()).result.bp, 'BP-0002');
});
