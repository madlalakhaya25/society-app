// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.29.0, the security release (approved by the owner on 19 Dec 2026). Each part of it, against the real server code with a small
// in-memory store: wrong-try limits per internet address, sign-in links with which the member chooses their own code (admins never
// see codes), PIN resets with a one-time link, cellphone changes confirmed by a second full admin, no confirming for one's own
// membership or for a member one just reset, what members and limited admins read, the backup script's Google client, the midnight
// check's key, and sessions ended by a new code. Every name, number, address and email here is made up.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as codes from '../../supabase/functions/api/lib/codes.js';
import { clientIp, ipRef, takeTry, giveBack, dailyIpTry } from '../../supabase/functions/api/lib/throttle.js';
import { memberSignIn, memberLinkSignIn, signMemberToken } from '../../supabase/functions/api/lib/signin.js';
import { adminMember } from '../../supabase/functions/api/lib/adminmembers.js';
import { adminCellDecide } from '../../supabase/functions/api/lib/admincells.js';
import { adminNewPin } from '../../supabase/functions/api/lib/admin.js';
import { adminPinLinkSet, adminPinSignIn } from '../../supabase/functions/api/lib/adminpin.js';
import { addReset, resetBlock, RESET_DAYS } from '../../supabase/functions/api/lib/resets.js';
import { notOwnBp } from '../../supabase/functions/api/lib/adminauth.js';
import { noEmails, noAccounts } from '../../supabase/functions/api/lib/reads.js';
import { audienceOk } from '../../supabase/functions/api/lib/migrate.js';
import { handle, memberStillValid } from '../../supabase/functions/api/lib/app.js';
import { memDb } from './memdb.mjs';

const SID = 'demo', S = `societies/${SID}`, DAY = 864e5;
const OWNER = 'owner@test.local', A = 'a@test.local', B = 'b@test.local', L = 'l@test.local';
const IP = '198.51.100.7', IP2 = '203.0.113.9'; // addresses kept for documentation, never real ones
let docs;
/** An admin signed in with Google (the default) or with a PIN. */
const as = (email, data, { pin = false, ip = IP } = {}) => ({ auth: { token: { email, email_verified: true, ...(pin ? { via: 'pin', sid: SID, pv: Number((docs[`${S}/admins/${email}`] || {}).pv) || 0 } : {}) } }, data: { sid: SID, ...data }, ip });
const anyone = (data, ip = IP) => ({ auth: null, data: { sid: SID, ...data }, ip });
const err = (p) => p.then(() => { throw new Error('expected an error'); }, (e) => e);
const member = (n) => ({ bp: `BP-090${n}`, name: `Made${n}`, surname: 'Up', cell: `082000090${n}`, status: 'active', joinedAt: new Date(Date.now() - 90 * DAY), regFee: { status: 'paid' }, popia: { version: '2' }, calls: {}, family: [] });

test.beforeEach(async () => {
  env.secret = async () => 'unit-test-pepper';
  docs = {
    [S]: { name: 'Demo', levy: 75, popiaVersion: '2', memberUrl: 'https://members.example.org', owners: [OWNER] },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/admins/${A}`]: { email: A, name: 'Admin A', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${L}`]: { email: L, name: 'Admin L', role: 'limited', popia: { version: '2' } },
    [`${S}/stats/roster`]: { list: [] },
  };
  for (const n of [1, 2, 3, 4, 5, 6]) {
    docs[`${S}/members/BP-090${n}`] = member(n);
    // Codes given before 2.29.0 have 4 digits: they keep working.
    docs[`${S}/private/codes/members/BP-090${n}`] = { hash: await codes.hashCode('unit-test-pepper', SID, `BP-090${n}`, '4821') };
  }
  env.db = memDb(docs);
});

/* ---------- 4. wrong-try limits ---------- */

test('wrong tries are counted before the check, and given back when right; one internet address has its own limit', async () => {
  const now = Date.now(), ref = env.db.doc(`${S}/private/limits/members/BP-0901`);
  for (let i = 0; i < 5; i++) assert.strictEqual(await takeTry(ref, now + i, codes.isBlocked), true);
  assert.strictEqual(await takeTry(ref, now + 9, codes.isBlocked), false, 'the 6th try in the hour is not even checked');
  await giveBack(ref, now + 4);
  assert.strictEqual(docs[ref.path].fails.length, 4, 'a right try is taken off again');
  await giveBack(ref, now, true);
  assert.deepStrictEqual(docs[ref.path].fails, [], 'and a right code forgets the wrong ones');
  assert.strictEqual(codes.ipBlocked(Array(codes.LIMITS.ipPerHour - 1).fill(now), now), false);
  assert.strictEqual(codes.ipBlocked(Array(codes.LIMITS.ipPerHour).fill(now), now), true);
  const req = (h) => ({ headers: new Headers(h) });
  assert.strictEqual(clientIp(req({ 'x-forwarded-for': `${IP}, 10.0.0.1` })), IP);
  assert.strictEqual(clientIp(req({ 'cf-connecting-ip': IP2, 'x-forwarded-for': IP })), IP2);
  assert.strictEqual(clientIp(req({})), '');
  assert.strictEqual(await ipRef(SID, ''), null, 'no address known: no address limit (the member limit still holds)');
});

test('sign-in: 20 wrong codes from one internet address stop it for the hour, across BP numbers; the address itself is never kept', async () => {
  const signIn = (n, code, ip = IP) => memberSignIn(anyone({ bp: `BP-090${n}`, cell: `082000090${n}`, code }, ip));
  const ok = await signIn(1, '4821');
  assert.match(ok.token, /^m\./, 'an old 4-digit code still works');
  assert.strictEqual(JSON.parse(Buffer.from(ok.token.split('.')[1], 'base64url').toString()).cv, 0, 'every session carries the code version');
  for (const n of [1, 2, 3, 4, 5]) for (let i = 0; i < 4; i++) assert.match((await err(signIn(n, '000000'))).message, /could not match/);
  const e = await err(signIn(6, '4821'));
  assert.strictEqual(e.code, 'resource-exhausted');
  assert.match(e.message, /from this phone or network/, 'the right code too, from that address, for the hour');
  assert.match((await signIn(6, '4821', IP2)).token, /^m\./, 'another address is not affected');
  assert.ok(!JSON.stringify(docs).includes(IP) && !Object.keys(docs).some((p) => p.includes(IP)), 'only a peppered hash of the address');
});

test('joining online: at most 10 a day from one internet address', async () => {
  const now = Date.now();
  for (let i = 0; i < 10; i++) assert.strictEqual(await dailyIpTry(SID, 'joinip', IP, now + i, 10), true);
  assert.strictEqual(await dailyIpTry(SID, 'joinip', IP, now + 11, 10), false);
  assert.strictEqual(await dailyIpTry(SID, 'joinip', IP2, now, 10), true);
  assert.strictEqual(await dailyIpTry(SID, 'joinip', IP, now + DAY + 20, 10), true, 'the next day it works again');
});

/* ---------- 2. sign-in links: the member chooses the code ---------- */

test('"Send sign-in link": no code for the admin; the member chooses a 6-digit code with it; it works once; every session ends then', async () => {
  const before = await memberSignIn(anyone({ bp: 'BP-0901', cell: '0820000901', code: '4821', trusted: true }));
  const r = await adminMember(as(A, { bp: 'BP-0901', op: 'link' }));
  assert.ok(!('code' in r), 'admins never see a code');
  assert.match(r.link, /^https:\/\/members\.example\.org\/\?bp=0901&k=[a-z0-9]{20}$/);
  assert.ok(r.wa.startsWith('https://wa.me/27820000901?text=') && !/\d{4,}/.test(decodeURIComponent(r.wa.split('?text=')[1]).replace(r.link, '')), 'no code in the message');
  assert.deepStrictEqual(docs[`${S}/members/BP-0901`].resets.map((x) => [x.what, x.byEmail]), [['link', A]], 'kept: who sent it');
  assert.ok(await memberStillValid({ sid: SID, bp: 'BP-0901', cv: 0, trusted: true }), 'sending a link alone signs nobody out');
  const k = new URL(r.link).searchParams.get('k');
  const use = (newCode, last4 = '0901') => memberLinkSignIn(anyone({ bp: 'BP-0901', k, last4, ...(newCode ? { newCode } : {}) }));
  assert.strictEqual((await err(use(''))).code, 'failed-precondition', 'the member must choose a code');
  assert.match((await err(use('1234'))).message, /6 digits/);
  assert.ok((await err(use('123456'))).message, 'too easy');
  const done = await use('583920');
  assert.strictEqual(done.codeSet, true);
  assert.strictEqual(JSON.parse(Buffer.from(done.token.split('.')[1], 'base64url').toString()).cv, 1);
  assert.strictEqual(docs[`${S}/private/codes/members/BP-0901`].digits, 6);
  assert.match((await err(use('583920'))).message, /expired or did not work/, 'once only');
  assert.strictEqual(await memberStillValid({ sid: SID, bp: 'BP-0901', cv: 0, trusted: true }), false, 'the old "own phone" sign-in ended');
  assert.strictEqual(await memberStillValid({ sid: SID, bp: 'BP-0901', cv: 0 }), false, 'and a 12-hour one too');
  assert.ok(before.token && (await memberSignIn(anyone({ bp: 'BP-0901', cell: '0820000901', code: '583920' }))).token, 'the chosen code signs in');
  assert.match((await err(memberSignIn(anyone({ bp: 'BP-0901', cell: '0820000901', code: '4821' })))).message, /could not match/, 'the old one no longer');
});

test('a newer link replaces the older one; limited admins cannot send links', async () => {
  const k1 = new URL((await adminMember(as(A, { bp: 'BP-0902', op: 'link' }))).link).searchParams.get('k');
  const k2 = new URL((await adminMember(as(B, { bp: 'BP-0902', op: 'code' }))).link).searchParams.get('k');
  assert.match((await err(memberLinkSignIn(anyone({ bp: 'BP-0902', k: k1, last4: '0902', newCode: '583920' })))).message, /expired or did not work/);
  assert.ok((await memberLinkSignIn(anyone({ bp: 'BP-0902', k: k2, last4: '0902', newCode: '583920' }))).token);
  assert.match((await err(adminMember(as(L, { bp: 'BP-0902', op: 'link' })))).message, /Only full admins/);
});

test('12-hour and view-as sessions end with a new code or leaving; a 12-hour session from before 2.29.0 (no cv) lasts its 12 hours', async () => {
  docs[`${S}/members/BP-0903`].cv = 2;
  assert.strictEqual(await memberStillValid({ sid: SID, bp: 'BP-0903', cv: 2 }), true);
  assert.strictEqual(await memberStillValid({ sid: SID, bp: 'BP-0903', cv: 1 }), false);
  assert.strictEqual(await memberStillValid({ sid: SID, bp: 'BP-0903', cv: 1, viewAs: OWNER }), false, 'view as member too');
  assert.strictEqual(await memberStillValid({ sid: SID, bp: 'BP-0903' }), true);
  assert.strictEqual(await memberStillValid({ sid: SID, bp: 'BP-0903', trusted: true }), false, 'an own-phone one without cv was already ended by a code version');
  docs[`${S}/members/BP-0903`].status = 'left';
  assert.strictEqual(await memberStillValid({ sid: SID, bp: 'BP-0903' }), false);
  assert.strictEqual(await memberStillValid({ sid: SID, bp: 'BP-0999', cv: 0 }), false);
  // The real api: a refused session is "no access", as for a kept sign-in.
  const token = await signMemberToken({ role: 'member', sid: SID, bp: 'BP-0904', cv: 0 });
  docs[`${S}/members/BP-0904`].cv = 1;
  const res = await handle(new Request('http://127.0.0.1/functions/v1/api', { method: 'POST', headers: { 'x-member-token': token }, body: JSON.stringify({ fn: 'read', data: { path: `${S}/members/BP-0904` } }) }));
  assert.strictEqual(res.status, 403);
});

/* ---------- 3. no confirming for your own membership, or after a reset ---------- */

test('an admin who sent a link or asked for a new cellphone number does not confirm that member\'s own payments for 30 days', () => {
  const now = Date.now(), m = { bp: 'BP-0901' };
  addReset(m, 'link', { name: 'Admin A', email: 'A@test.local' }, new Date(now - DAY));
  const sent = { no: 'P-0901', bp: 'BP-0901' }, recorded = { ...sent, recordedBy: B };
  assert.match(resetBlock(A, m, sent, now), /sent them a sign-in link in the last 30 days/);
  assert.strictEqual(resetBlock(B, m, sent, now), '', 'a different admin may');
  assert.strictEqual(resetBlock(A, m, recorded, now), '', 'a payment an admin recorded has the two-admin rule already');
  assert.strictEqual(resetBlock(A, m, sent, now + RESET_DAYS * DAY), '', 'after 30 days');
  addReset(m, 'cell', { name: 'Admin B', email: B }, new Date(now));
  assert.match(resetBlock(B, m, sent, now), /asked to change their cellphone number/);
  for (let i = 0; i < 12; i++) addReset(m, 'link', { name: 'X', email: 'x@test.local' });
  assert.deepStrictEqual(m.resets.map((r) => `${r.what} ${r.byEmail}`), ['link a@test.local', 'cell ' + B.toLowerCase(), 'link x@test.local'], '2.81.0: the same admin doing the same thing again replaces their entry');
});

test('2.81.0: B\'s sign-in block survives 10 pay links from A; entries older than 30 days go; at most 50 are kept', () => {
  const now = Date.now(), m = { bp: 'BP-0902' }, sent = { no: 'P-0902', bp: 'BP-0902' };
  addReset(m, 'link', { name: 'Admin B', email: B }, new Date(now - 2 * DAY));
  for (let i = 0; i < 10; i++) addReset(m, 'paylink', { name: 'Admin A', email: A }, new Date(now - DAY + i * 1000));
  assert.match(resetBlock(B, m, sent, now), /sent them a sign-in link in the last 30 days/, 'B is still stopped');
  assert.match(resetBlock(A, m, sent, now), /made their pay link in the last 30 days/);
  assert.strictEqual(m.resets.length, 2, 'one entry each');
  // An entry older than 30 days goes when the next one is added; one inside the 30 days stays, however many others come.
  const old = { bp: 'BP-0903', resets: [{ what: 'link', byEmail: 'old@test.local', at: new Date(now - (RESET_DAYS + 1) * DAY) }] };
  addReset(old, 'cell', { name: 'Admin B', email: B }, new Date(now));
  assert.deepStrictEqual(old.resets.map((r) => r.what), ['cell']);
  const many = { bp: 'BP-0904' };
  for (let i = 0; i < 60; i++) addReset(many, 'paylink', { name: `Admin ${i}`, email: `a${i}@test.local` }, new Date(now - 60e3 + i));
  assert.strictEqual(many.resets.length, 50);
  assert.strictEqual(many.resets[49].byEmail, 'a59@test.local', 'the newest are kept');
});

test('an admin linked to their own BP number never confirms or approves for it', () => {
  assert.throws(() => notOwnBp({ bp: 'BP-0901' }, 'bp-0901', 'its payments'), /BP-0901 is your own membership, so you cannot confirm or approve its payments/);
  assert.doesNotThrow(() => notOwnBp({ bp: 'BP-0901' }, 'BP-0902'));
  assert.doesNotThrow(() => notOwnBp({ bp: '' }, 'BP-0901'));
});

/* ---------- 2. cellphone changes need a second full admin ---------- */

test('a new cellphone number waits for a different full admin, not for their own membership; the old number is told', async () => {
  const ask = await adminMember(as(A, { bp: 'BP-0901', op: 'details', data: { name: 'Made1', surname: 'Up', cell: '083 555 0101' } }));
  assert.ok(ask.second && /^N-\d{4}$/.test(ask.cellChange));
  assert.strictEqual(docs[`${S}/members/BP-0901`].cell, '0820000901', 'nothing changes yet');
  const no = ask.cellChange;
  assert.match((await err(adminCellDecide(as(A, { no, decision: 'confirmed' })))).message, /different full admin/);
  assert.match((await err(adminCellDecide(as(L, { no, decision: 'confirmed' })))).message, /Only full admins/);
  docs[`${S}/admins/${B}`].bp = 'BP-0901';
  assert.match((await err(adminCellDecide(as(B, { no, decision: 'confirmed' })))).message, /your own membership/);
  const r = await adminCellDecide(as(OWNER, { no, decision: 'confirmed' }));
  assert.strictEqual(docs[`${S}/members/BP-0901`].cell, '0835550101');
  const notice = decodeURIComponent(r.wa.split('?text=')[1]);
  assert.ok(r.wa.startsWith('https://wa.me/27820000901'), 'sent to the OLD number');
  assert.match(notice, /ending 0101/);
  assert.ok(!notice.includes('0835550101'));
  assert.deepStrictEqual(docs[`${S}/members/BP-0901`].resets.map((x) => [x.what, x.byEmail]), [['cell', A]], 'the admin who asked is kept');
  assert.match((await err(adminCellDecide(as(OWNER, { no, decision: 'confirmed' })))).message, /already dealt with/);
});

/* ---------- 1. PINs ---------- */

test('PINs: an admin makes only their own new PIN (signed in with Google); the owner resets others with a one-time link', async () => {
  const own = await adminNewPin(as(A, {}));
  assert.match(own.pin, /^\d{6}$/);
  assert.match((await err(adminNewPin(as(A, {}, { pin: true })))).message, /sign in with Google first/);
  assert.match((await err(adminNewPin(as(A, { email: B })))).message, /Only the society owner/);
  const r = await adminNewPin(as(OWNER, { email: A }));
  assert.ok(!('pin' in r) && /^[a-z0-9]{20}$/.test(r.link) && r.hours === 48, 'a link, never the PIN');
  assert.strictEqual(docs[`${S}/admins/${A}`].pinHash, null, 'the old PIN stops working at once');
  assert.strictEqual(docs[`${S}/admins/${A}`].pv, 2, 'and every phone signed in with it is signed out');
  assert.ok(Object.values(docs).some((d) => d && d.action === "Reset an admin's PIN"), 'logged, so the admin can see it');
  const r2 = await adminNewPin(as(OWNER, { email: A }));
  assert.match((await err(adminPinLinkSet(anyone({ k: r.link, pin: '736205' })))).message, /expired or was already used/, 'a newer link replaces it');
  assert.match((await err(adminPinLinkSet(anyone({ k: r2.link, pin: '777777' })))).message, /too easy/);
  const set = await adminPinLinkSet(anyone({ k: r2.link, pin: '736205' }));
  assert.deepStrictEqual([set.email, set.name], [A, 'Admin A']);
  assert.match((await err(adminPinLinkSet(anyone({ k: r2.link, pin: '736205' })))).message, /expired or was already used/, 'once only');
  assert.ok((await adminPinSignIn(anyone({ name: 'Admin A', pin: '736205' }))).token);
  assert.ok(!JSON.stringify(docs).includes('736205'), 'the PIN is kept only as a hash');
});

/* ---------- 7. what members and limited admins read ---------- */

test('members never get an admin\'s email; limited admins never get a family\'s bank account or the claimant\'s cellphone', () => {
  const at = new Date('2026-12-01T10:00:00Z');
  const m = noEmails({ name: 'Demo', owners: [OWNER, 'Not an email'], payoutApprovers: [{ name: 'Admin A', email: A }], decidedByEmail: B, decidedBy: 'Admin B', recordedBy: A, at, n: 3 });
  assert.deepStrictEqual(m, { name: 'Demo', owners: ['Not an email'], payoutApprovers: [{ name: 'Admin A' }], decidedBy: 'Admin B', at, n: 3 });
  assert.ok(m.at instanceof Date, 'dates are left as they are');
  const r = noAccounts({ no: 'C-0901', claimantCell: '0820000999', payout: { amount: 1000, account: 'Made-up Bank 000111222', paidTo: 'Made Up' }, parts: [{ amount: 500, account: 'x' }], bankLetter: { file: 'f.pdf', facts: { account: 'y' }, robotRead: { account: 'z' } }, cellNote: 'kept' });
  assert.deepStrictEqual(r, { no: 'C-0901', payout: { amount: 1000, paidTo: 'Made Up' }, parts: [{ amount: 500 }], bankLetter: { file: 'f.pdf' }, cellNote: 'kept' });
});

/* ---------- 5. the backup script's Google client; the old import is gone ---------- */

// 2.66.0: the second-owner rule for deleting slips was replaced by the owner's decision of 24 Dec 2026 (slipstore.test.mjs).
test('backups and the slip archive accept only the configured Google client; the old import is gone', async () => {
  const ids = ['111-made-up.apps.googleusercontent.com'];
  assert.strictEqual(audienceOk({ aud: ids[0] }, ids), true);
  assert.strictEqual(audienceOk({ aud: ids[0], azp: ids[0] }, ids), true);
  assert.strictEqual(audienceOk({ aud: ids[0], azp: 'other-client' }, ids), false);
  assert.strictEqual(audienceOk({ aud: 'other-client' }, ids), false);
  assert.strictEqual(audienceOk({ aud: ids[0] }, []), false, 'nothing configured: refused');
  // 2.91.2: /api/migrate is gone: what the old app's script sends is an unknown action, and no society is made.
  const r = await handle(new Request('http://127.0.0.1/functions/v1/api/migrate', { method: 'POST', body: JSON.stringify({ sid: 'old-app-test', mode: 'write', data: { society: { name: 'Made up' } } }) }));
  assert.deepStrictEqual([r.status, (await r.json()).error.message], [404, 'Unknown action.']);
  assert.ok(!(await env.db.doc('societies/old-app-test').get()).exists);
});

/* ---------- 9. the midnight check needs its key ---------- */

test('the midnight check runs only with the database job\'s key', async () => {
  const post = (headers) => handle(new Request('http://127.0.0.1/functions/v1/api', { method: 'POST', headers, body: JSON.stringify({ fn: 'dailyCheck' }) }));
  assert.strictEqual((await post({})).status, 403);
  assert.strictEqual((await post({ 'x-cron-key': 'a-guess' })).status, 403);
  assert.deepStrictEqual(await (await post({})).json(), { error: { code: 'permission-denied', message: 'Not allowed.' } });
});
