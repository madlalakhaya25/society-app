// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.81.0 (the owner, 24 Dec 2026), each member's own pay link (paylink.js): a full admin makes it, the member opens it without a code
// and sends one proof. Every safety rule has its own test here: the token, the hash, the 14 days, the limit for one internet address,
// one refusal for every link that does not work, the little the page is told, nobody else's data, one proof as the member's own
// payment waiting for a check, the activity log, never Claude, a new link stops the old one, Stop, and no address leaking. Made-up data.
import test from 'node:test';
import assert from 'node:assert';
import { yr } from './year.mjs';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminPayLink, payLinkInfo, payLinkPay, newPayToken, TOKEN_LEN, LINK_DAYS, LOOKS_PER_IP } from '../../supabase/functions/api/lib/paylink.js';
import { memberBuddy, buddyPay, buddyInfo } from '../../supabase/functions/api/lib/buddy.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { confirmBlock, stuckWith } from '../../supabase/functions/api/lib/claim.js';
import { sniffType, takeFile, checkSlip } from '../../supabase/functions/api/lib/member.js';
import { dailyIpTry } from '../../supabase/functions/api/lib/throttle.js';
import { trimLinks, claimLink, useLink, CLAIM_MS } from '../../supabase/functions/api/lib/linkclaim.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { remindMsg, holdMsg, payLinkMsg, ownLine } from '../../web/admin/remindmsg.js';
import { remindLine } from '../../web/admin/flags.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), today = new Date(NOW + 2 * 36e5).toISOString().slice(0, 10);
const NO_LINK = 'This link does not work any more. Please ask an admin for a new one.';
const FULL = 'full@test.local', FULL2 = 'other@test.local', SUPER = 'super@test.local', LIMITED = 'limited@test.local';
let docs, ups, failUpload = false, ipN = 0;
const call = (n, d) => ({ id: `L-000${n}`, open: true, amount: 75, person: `Gogo Test${n}`, openedAt: ago(d), due: ago(d - 5) });
const member = (bp, extra = {}) => ({ bp, name: 'Jabu Sipho', surname: 'Invented', cell: '0720000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' },
  popia: { version: '1', acceptedAt: ago(90) }, calls: {}, family: [{ id: 'f1', name: 'Gogo Invented', role: 'dependant' }], ...extra });
const setup = (extra = {}) => {
  ups = []; failUpload = false;
  docs = {
    [S]: { levy: 75, name: 'Demo', memberUrl: 'https://members.example.com/', bank: { bank: 'Test Bank', accountNumber: '000' } },
    [`${S}/calls/L-0001`]: call(1, 20), [`${S}/calls/L-0002`]: call(2, 12),
    [`${S}/members/BP-0001`]: member('BP-0001', { onHold: { since: ago(15), callId: 'L-0001' } }),
    [`${S}/members/BP-0002`]: member('BP-0002', { name: 'Other Person', cell: '0720000002' }),
    [`${S}/admins/${FULL}`]: { email: FULL, name: 'Full Admin', role: 'full', popia: { version: '1' } },
    [`${S}/admins/${LIMITED}`]: { email: LIMITED, name: 'Limited Admin', role: 'limited', popia: { version: '1' } },
    [`${S}/admins/${FULL2}`]: { email: FULL2, name: 'Other Admin', role: 'full', popia: { version: '1' } },
    [`${S}/admins/${SUPER}`]: { email: SUPER, name: 'Super Admin', role: 'full', super: true, popia: { version: '1' } },
    ...extra,
  };
  env.db = memDb(docs); env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async (p) => { if (failUpload) throw new Error('upload failed'); ups.push(p); }, remove: async () => {} };
};
const admin = (data, email = FULL) => ({ auth: { token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
// Each look comes from its own internet address unless a test says otherwise (the limit is tested on its own).
const anyone = (data, ip = `10.0.0.${++ipN % 250}`) => ({ auth: null, data: { sid: 'demo', ...data }, ip });
const make = async (bp = 'BP-0001') => { const r = await adminPayLink(admin({ op: 'make', bp })); return { ...r, token: r.url.split('?pay=')[1] }; };
const slip = (n = 1) => ({ type: 'image/png', data: btoa('\x89PNG\r\n\x1a\nslip ' + n) }); // a PNG's first bytes (member.js sniffType)
const pays = () => Object.keys(docs).filter((p) => p.startsWith(`${S}/payments/`)).map((p) => docs[p]);
const logs = () => Object.keys(docs).filter((p) => p.startsWith(`${S}/log/`)).map((p) => docs[p]);
const refusal = (p) => p.then(() => { throw new Error('expected a refusal'); }, (e) => `${e.code}|${e.message}`);

test('the token: 32 characters from 31, at least 128 bits, from the secure random numbers, all different', () => {
  assert.ok(TOKEN_LEN * Math.log2(31) >= 128, `${TOKEN_LEN * Math.log2(31)} bits`);
  const seen = new Set();
  for (let i = 0; i < 2000; i++) { const t = newPayToken(); assert.match(t, /^[abcdefghjkmnpqrstuvwxyz23456789]{32}$/); seen.add(t); }
  assert.strictEqual(seen.size, 2000);
  assert.match(readFileSync(new URL('../../supabase/functions/api/lib/paylink.js', import.meta.url), 'utf8'), /codes\.randomInt\(ALPHABET\.length\)/, 'codes.randomInt (crypto.getRandomValues), never Math.random');
});

test('only a peppered hash is kept: the token is in no record, and another pepper opens nothing', async () => {
  setup();
  const { token, url, until } = await make();
  assert.strictEqual(url, `https://members.example.com/?pay=${token}`, 'no BP number in the address');
  assert.ok(Math.abs(until - (NOW + LINK_DAYS * DAY)) < 60e3);
  assert.ok(!JSON.stringify(docs).includes(token));
  const keys = Object.keys(docs).filter((k) => k.includes('/private/paylink/links/'));
  assert.strictEqual(keys.length, 1); assert.match(keys[0].split('/').pop(), /^[0-9a-f]{64}$/);
  assert.deepStrictEqual(Object.keys(docs[keys[0]]).sort(), ['bp', 'by', 'byEmail', 'exp'], 'who made it (2.81.0: the two-admin rule), never the token');
  env.secret = async () => 'another-pepper';
  assert.strictEqual(await refusal(payLinkInfo(anyone({ token }))), `failed-precondition|${NO_LINK}`);
});

test('the page is told only the first name, BP number, amount owed, bank details and the end date: nothing about the family', async () => {
  setup();
  const { token, until } = await make();
  const info = await payLinkInfo(anyone({ token }));
  assert.deepStrictEqual(info, { name: 'Jabu', bp: 'BP-0001', amount: 150, bank: { bank: 'Test Bank', accountNumber: '000' }, until });
  assert.ok(!/Invented|0720000001|Gogo|onHold|hold/i.test(JSON.stringify(info)), 'no surname, cellphone, family or hold');
});

test('the 14 days are checked on the server: an expired link is refused for the page and the proof', async () => {
  setup();
  const { token } = await make();
  docs[Object.keys(docs).find((k) => k.includes('/private/paylink/links/'))].exp = NOW - 1;
  assert.strictEqual(await refusal(payLinkInfo(anyone({ token }))), `failed-precondition|${NO_LINK}`);
  assert.strictEqual(await refusal(payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip() }))), `failed-precondition|${NO_LINK}`);
  assert.strictEqual(pays().length, 0);
});

test('one refusal, word for word, for every link that does not work: no way to tell them apart', async () => {
  setup();
  const a = await make(), b = await make(); // b replaced a
  const c = await make('BP-0002'); await adminPayLink(admin({ op: 'stop', bp: 'BP-0002' })); // stopped
  setup({}); const d = await make(); docs[`${S}/members/BP-0001`].status = 'left'; // the member left
  const tries = [a.token, b.token, c.token, d.token, newPayToken(), 'x', '', 'A'.repeat(32), d.token + 'a', d.token.slice(1), '../'.repeat(11)];
  const said = new Set();
  for (const token of tries) said.add(await refusal(payLinkInfo(anyone({ token }))));
  said.add(await refusal(payLinkInfo(anyone({ token: d.token, sid: 'other-society' }))));
  said.add(await refusal(payLinkInfo(anyone({ token: d.token, sid: 'Bad Sid!' }))));
  said.add(await refusal(payLinkPay(anyone({ token: newPayToken(), amount: 75, paidOn: today, file: slip() }))));
  assert.deepStrictEqual([...said], [`failed-precondition|${NO_LINK}`]);
});

test('a malformed link is refused before anything is read or counted (no store look-up to time)', async () => {
  setup();
  const before = JSON.stringify(docs);
  for (const token of ['', 'short', 'O'.repeat(32), '0'.repeat(32), 'a'.repeat(31), 'a'.repeat(33)]) await refusal(payLinkInfo(anyone({ token })));
  assert.strictEqual(JSON.stringify(docs), before);
});

test('at most 60 looks a day from one internet address, good link or not; another address is not held up', async () => {
  setup();
  const { token } = await make();
  for (let i = 0; i < LOOKS_PER_IP; i++) await refusal(payLinkInfo(anyone({ token: newPayToken() }, '192.0.2.7')));
  assert.match(await refusal(payLinkInfo(anyone({ token }, '192.0.2.7'))), /Too many tries today/);
  assert.match(await refusal(payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip() }, '192.0.2.7'))), /Too many tries today/);
  assert.strictEqual((await payLinkInfo(anyone({ token }, '192.0.2.8'))).bp, 'BP-0001');
  assert.ok(!JSON.stringify(docs).includes('192.0.2.7'), 'only a hash of the address is kept');
});

test('one proof: the member\'s own payment, waiting for a check by an admin; the hold stays; then the link stops working', async () => {
  setup();
  const { token } = await make(), pay = (x) => payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip(), ...x }));
  failUpload = true; await assert.rejects(pay({ rid: 'aaaaaaaa1' }), /upload failed/); failUpload = false; // put back: it still works
  const r = await pay({ rid: 'aaaaaaaa2' }), p = docs[`${S}/payments/${r.payNo}`];
  assert.deepStrictEqual([p.bp, p.plan.paid, p.amount, p.status, p.method, 'buddy' in p, 'recordedBy' in p], ['BP-0001', ['L-0001'], 75, 'to-check', 'EFT', false, false]);
  assert.match(p.checks, /Sent with the member's own pay link \(no sign-in\)/);
  assert.ok(docs[`${S}/members/BP-0001`].onHold, 'nothing changes until an admin checks it');
  assert.deepStrictEqual(await pay({ rid: 'aaaaaaaa2' }), { payNo: r.payNo }, 'the same one sent again after a weak signal: the first answer');
  assert.strictEqual(await refusal(pay({ rid: 'aaaaaaaa3' })), `failed-precondition|${NO_LINK}`);
  assert.strictEqual(await refusal(payLinkInfo(anyone({ token }))), `failed-precondition|${NO_LINK}`);
  assert.strictEqual(pays().length, 1);
});

test('the first answer again needs the link too: someone with only the request id gets nothing', async () => {
  setup();
  const { token } = await make(), r = await payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip(), rid: 'bbbbbbbb1' }));
  assert.ok(r.payNo);
  assert.strictEqual(await refusal(payLinkPay(anyone({ token: newPayToken(), rid: 'bbbbbbbb1' }))), `failed-precondition|${NO_LINK}`);
});

test('two copies sent at once are one payment', async () => {
  setup();
  const { token } = await make();
  const r = await Promise.allSettled([1, 2].map((n) => payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip(n), rid: 'cccccccc' + n }))));
  assert.strictEqual(r.filter((x) => x.status === 'fulfilled').length, 1);
  assert.strictEqual(pays().length, 1);
});

test('nobody else\'s data: whatever the page sends, the proof is the link\'s member\'s, and it chooses nothing else', async () => {
  setup();
  const { token } = await make();
  const r = await payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip(), bp: 'BP-0002', items: ['L-0002'], helps: ['C-0001'], boost: 'C-0001', pot: true, method: 'Cash to an admin', from: 'BP-0002' }));
  const p = docs[`${S}/payments/${r.payNo}`];
  assert.deepStrictEqual([p.bp, p.items, p.plan.paid, p.method, 'helps' in p, 'pot' in p], ['BP-0001', ['L-0001', 'L-0002'], ['L-0001'], 'EFT', false, false], 'the oldest first, as for every payment: never the items the page sends');
  assert.ok(!docs[`${S}/members/BP-0002`].calls['L-0001'] && !pays().some((x) => x.bp === 'BP-0002'));
});

test('a new link stops the old one; Stop takes it away at once; status says until when', async () => {
  setup();
  const a = await make(), b = await make();
  assert.strictEqual(await refusal(payLinkInfo(anyone({ token: a.token }))), `failed-precondition|${NO_LINK}`);
  assert.strictEqual((await payLinkInfo(anyone({ token: b.token }))).bp, 'BP-0001');
  assert.strictEqual(Object.keys(docs).filter((k) => k.includes('/private/paylink/links/')).length, 1);
  assert.deepStrictEqual(await adminPayLink(admin({ op: 'status', bp: 'BP-0001' })), { until: b.until, by: 'Full Admin' });
  assert.deepStrictEqual(await adminPayLink(admin({ op: 'stop', bp: 'BP-0001' })), { stopped: true });
  assert.strictEqual(await refusal(payLinkInfo(anyone({ token: b.token }))), `failed-precondition|${NO_LINK}`);
  assert.deepStrictEqual(await adminPayLink(admin({ op: 'status', bp: 'BP-0001' })), { until: 0 });
  assert.deepStrictEqual(await adminPayLink(admin({ op: 'stop', bp: 'BP-0001' })), { stopped: false });
});

test('every change is in the activity log, with the BP number and never the link', async () => {
  setup();
  const { token } = await make(); await make(); await adminPayLink(admin({ op: 'stop', bp: 'BP-0001' }));
  const t2 = (await make()).token;
  await payLinkPay(anyone({ token: t2, amount: 75, paidOn: today, file: slip() }));
  const l = logs().map((x) => `${x.admin} | ${x.action} | ${x.details}`);
  assert.deepStrictEqual(l.filter((x) => /pay link/.test(x)).map((x) => x.replace(/\bP-\d+/, 'P-…')), [
    'Full Admin | Made a pay link | BP-0001: works 14 days, for one proof',
    'Full Admin | Made a pay link | BP-0001: works 14 days, for one proof (the earlier link stopped working)',
    'Full Admin | Stopped a pay link | BP-0001: the link does not work any more',
    'Full Admin | Made a pay link | BP-0001: works 14 days, for one proof',
    'Member BP-0001 | Member sent a payment with their pay link | P-… BP-0001: R75',
  ]);
  assert.ok(!JSON.stringify(logs()).includes(token) && !JSON.stringify(logs()).includes(t2));
});

test('only full admins make, stop or look; never a limited admin, a member, someone signed out or Claude', async () => {
  setup();
  for (const op of ['make', 'stop', 'status']) {
    await assert.rejects(adminPayLink(admin({ op, bp: 'BP-0001' }, LIMITED)), /Only full admins/);
    await assert.rejects(adminPayLink({ auth: { token: { role: 'member', sid: 'demo', bp: 'BP-0001' } }, data: { sid: 'demo', op, bp: 'BP-0001' } }), /sign in with your Google/);
    await assert.rejects(adminPayLink({ auth: null, data: { sid: 'demo', op, bp: 'BP-0001' } }), /sign in with your Google/);
    await assert.rejects(adminPayLink({ auth: { token: { robot: true, email: robot.ROBOT_EMAIL } }, data: { sid: 'demo', op, bp: 'BP-0001' } }), /Claude \(the robot\) cannot do this/);
  }
  assert.strictEqual(robot.robotMay('adminPayLink'), false);
  // Through the real entry point with the robot's key: refused before the action runs.
  const KEY = 'unit-test-robot-key-not-a-secret-0123456789';
  env.robotKeyHash = await robot.keyHash(KEY);
  const res = await handle(new Request('http://localhost/functions/v1/api', { method: 'POST', headers: { 'content-type': 'application/json', 'x-robot-key': KEY }, body: JSON.stringify({ fn: 'adminPayLink', data: { sid: 'demo', op: 'make', bp: 'BP-0001' } }) }));
  assert.strictEqual(res.status, 403);
  assert.strictEqual(Object.keys(docs).filter((k) => k.includes('/private/paylink/')).length, 0);
});

test('no link for a member who left or is not on the main list, who owes nothing, or when the member site is not set up', async () => {
  setup(); docs[`${S}/members/BP-0001`].status = 'left';
  await assert.rejects(adminPayLink(admin({ op: 'make', bp: 'BP-0001' })), /only for a member on the main list/);
  setup(); docs[`${S}/members/BP-0001`].calls = { 'L-0001': 'P-0001', 'L-0002': 'P-0002' };
  await assert.rejects(adminPayLink(admin({ op: 'make', bp: 'BP-0001' })), /BP-0001 owes nothing right now/);
  setup(); delete docs[S].memberUrl;
  await assert.rejects(adminPayLink(admin({ op: 'make', bp: 'BP-0001' })), /member site address is not set up/);
  await assert.rejects(adminPayLink(admin({ op: 'make', bp: 'BP-9999' })), /only for a member on the main list/);
  await assert.rejects(adminPayLink(admin({ op: 'open', bp: 'BP-0001' })), /Unknown action/);
});

test('paid in the meantime: the page says nothing to pay and takes no proof; it left: the same refusal as any link', async () => {
  setup();
  const { token } = await make();
  docs[`${S}/members/BP-0001`].calls = { 'L-0001': 'P-0001', 'L-0002': 'P-0002' };
  assert.strictEqual((await payLinkInfo(anyone({ token }))).amount, 0);
  assert.match(await refusal(payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip() }))), /Nothing to pay right now/);
  docs[`${S}/members/BP-0001`].status = 'left';
  assert.strictEqual(await refusal(payLinkInfo(anyone({ token }))), `failed-precondition|${NO_LINK}`);
});

test('a payment waiting for a check counts: the amount is what is still owed, as on Home', async () => {
  setup({ [`${S}/payments/P-0010`]: { no: 'P-0010', bp: 'BP-0001', amount: 75, status: 'to-check', items: ['L-0001'], plan: { paid: ['L-0001'], took: {}, credit: 0 } } });
  const { token } = await make();
  assert.strictEqual((await payLinkInfo(anyone({ token }))).amount, 75);
});

test('it never uses up the one buddy help in 6 months, and the buddy link stays separate', async () => {
  setup();
  const { token } = await make();
  await payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip() }));
  const me = { auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp: 'BP-0001' } }, data: {} };
  assert.ok((await memberBuddy(me)).token, 'the buddy link can still be made');
  assert.ok(!Object.keys(docs).some((k) => k.includes('/private/buddy/members/') && docs[k].usedNo));
});

test('no leaks: answers are never cached, the member site sends no referrer, and the link leaves the address bar and the saved copy', async () => {
  setup();
  const res = await handle(new Request('http://localhost/functions/v1/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fn: 'ping' }) }));
  assert.strictEqual(res.headers.get('cache-control'), 'no-store');
  const res2 = await handle(new Request('http://localhost/functions/v1/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fn: 'payLinkInfo', data: { sid: 'demo', token: 'nothing' } }) }));
  assert.strictEqual(res2.headers.get('cache-control'), 'no-store');
  const fb = JSON.parse(readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8')).hosting.find((h) => h.target === 'member');
  const all = fb.headers.find((h) => h.source === '**').headers;
  assert.strictEqual(all.find((h) => h.key === 'Referrer-Policy').value, 'no-referrer');
  const html = readFileSync(new URL('../../web/member/index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('<meta name="referrer" content="no-referrer">') > 0 && html.indexOf('<meta name="referrer"') < html.indexOf('<link'), 'before any file the page loads');
  const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
  const strip = app.slice(app.indexOf("params.get('pay')"), app.indexOf("show('paylink')"));
  assert.match(strip, /params\.delete\('pay'\)[\s\S]*history\.replaceState/, 'the link leaves the address bar before the page is shown');
  assert.ok(!/localStorage|sessionStorage/.test(app.slice(app.indexOf("params.get('pay')"), app.indexOf("run('payLinkPay'"))), 'the token is never saved on the phone');
  assert.match(readFileSync(new URL('../../web/member/sw.js', import.meta.url), 'utf8'), /!\(page && new URL\(r\.url\)\.search\)/, 'a page opened with a link in its address is not kept');
});

/* ---------- the admins' WhatsApp words (web/admin/remindmsg.js, flags.js): pure, no server ---------- */

test('the WhatsApp message carries the pay link only when an admin made one, and asks the member to keep it to themselves', () => {
  const link = { url: 'https://members.example.com/?pay=' + 'a'.repeat(32), until: Date.parse('2027-01-07T10:00:00Z') };
  assert.strictEqual(ownLine(link), `Your own pay page (no code needed): ${link.url}\nIt shows what you owe and where to send your proof. It works until Thu, 7 Jan${yr(2027)}. Please keep it to yourself.`);
  const soc = { name: 'Demo', memberUrl: 'https://members.example.com' }, c = { id: 'L-0001', amount: 75, person: 'Gogo Invented', due: new Date(Date.now() + 2 * DAY) };
  const plain = remindMsg(soc, c, { n: 'Jabu Sipho', bp: 'BP-0001' }, [c]), withLink = remindMsg(soc, c, { n: 'Jabu Sipho', bp: 'BP-0001', link }, [c]);
  assert.match(plain, /Pay here: https:\/\/members\.example\.com\/\?go=pay/); assert.ok(!/pay=/.test(plain));
  assert.ok(withLink.includes(ownLine(link)) && !/go=pay/.test(withLink) && withLink.includes('Your payment reference: BP-0001'));
  const r = { n: 'Jabu', bp: 'BP-0001', amount: 150, levy: 75, kind: 'silent', helped: 1 };
  assert.ok(!holdMsg(r).includes('pay='));
  assert.strictEqual(holdMsg({ ...r, link }), `${holdMsg(r)}\n\n${ownLine(link)}`);
  assert.strictEqual(payLinkMsg(soc, { n: 'jabu sipho', bp: 'BP-0001' }, link), `Sawubona Jabu. From Demo: your payment reference is BP-0001.\n${ownLine(link)}\n\nThank you!`);
  for (const m of [withLink, holdMsg({ ...r, link }), payLinkMsg(soc, { n: 'Jabu', bp: 'BP-0001' }, link)]) assert.ok(!/insur|cover|claim|payout|premium|guarantee|fine\b/i.test(m));
});

test('Remind today: "+ Pay link" until one is made, then the row says the message carries it', () => {
  const row = { bp: 'BP-0001', n: 'Jabu', s: 'Invented', callId: 'L-0001', day: 3, owes: [{}], reminded: false };
  assert.match(remindLine(row, 'https://wa.me/27720000001?text=x'), /data-rpl="BP-0001">\+ Pay link</);
  const done = remindLine(row, 'https://wa.me/27720000001?text=x', true);
  assert.ok(!/data-rpl/.test(done) && /Pay link in it/.test(done));
  assert.ok(!/data-rpl/.test(remindLine(row, '')), 'no cellphone: no link either');
});

/* ---------- 2.81.0, the security review of 24 Dec 2026 ---------- */

test('H1: the admin who made the link never confirms a proof sent with it, nor (30 days) one sent from the member\'s account; another admin does', async () => {
  setup();
  const { token } = await make(); // by Full Admin
  const link = docs[Object.keys(docs).find((k) => k.includes('/private/paylink/links/'))];
  assert.deepStrictEqual([link.by, link.byEmail], ['Full Admin', FULL]);
  assert.deepStrictEqual(docs[`${S}/members/BP-0001`].resets.map((r) => [r.what, r.byEmail]), [['paylink', FULL]]);
  const { payNo } = await payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip() }));
  const p = docs[`${S}/payments/${payNo}`];
  assert.deepStrictEqual(p.payLinkBy, { by: 'Full Admin', byEmail: FULL });
  assert.match(p.checks, /own pay link \(no sign-in\), made by Full Admin/);
  const MSG = "You made this member's pay link, so a different admin must confirm the payment sent with it.";
  assert.strictEqual(confirmBlock('FULL@test.local', p), MSG, 'whatever its capitals');
  assert.strictEqual(stuckWith(FULL, { ...p, reopened: { byEmail: FULL2, by: 'Other Admin', at: ago(1) }, amountFixedBy: { byEmail: FULL, by: 'Full Admin', at: ago(0) } }), '', 'a super admin\'s way round never opens for the maker');
  // Through the real call: refused for the maker, also as a super admin with a reason; nothing changes.
  const decide = (email, extra = {}) => adminDecidePayment(admin({ no: payNo, decision: 'confirmed', ...extra }, email));
  assert.strictEqual(await refusal(decide(FULL)), `failed-precondition|${MSG}`);
  docs[`${S}/admins/${FULL}`].super = true;
  assert.strictEqual(await refusal(decide(FULL, { superWhy: 'the other admin is away this week' })), `failed-precondition|${MSG}`);
  assert.strictEqual(docs[`${S}/payments/${payNo}`].status, 'to-check');
  // A payment sent from the member's own account (no link on it) in the 30 days: the maker is stopped by the reset too.
  docs[`${S}/payments/P-0901`] = { ...structuredClone(p), no: 'P-0901', payLinkBy: undefined, checks: '' };
  delete docs[`${S}/payments/P-0901`].payLinkBy;
  assert.match(await refusal(adminDecidePayment(admin({ no: 'P-0901', decision: 'confirmed' }, FULL))), /You made their pay link in the last 30 days, so a different admin must confirm payments sent from BP-0001's account\./);
  // A different admin confirms it.
  assert.strictEqual((await decide(FULL2)).ok, true);
  assert.strictEqual(docs[`${S}/payments/${payNo}`].status, 'confirmed');
});

test('M1 race 1: a link stopped (or replaced) while its proof is being saved stays stopped when the save fails', async () => {
  for (const how of ['stop', 'make']) {
    setup();
    const { token } = await make();
    let during;
    env.files.upload = async () => { await during(); throw new Error('upload failed'); };
    during = () => (how === 'stop' ? adminPayLink(admin({ op: 'stop', bp: 'BP-0001' })) : make());
    await assert.rejects(payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip(), rid: 'race1aaa' + how })), /upload failed/);
    env.files.upload = async (p) => { ups.push(p); };
    assert.strictEqual(await refusal(payLinkInfo(anyone({ token }))), `failed-precondition|${NO_LINK}`, `${how}: the old link stays dead`);
    assert.strictEqual(await refusal(payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip(2), rid: 'race1bbb' + how }))), `failed-precondition|${NO_LINK}`);
    assert.strictEqual(pays().length, 0);
  }
});

test('M1 race 2: a new link made while a proof is being saved stays known (status, Stop) and keeps working', async () => {
  setup();
  const { token } = await make();
  let fresh;
  const up = env.files.upload;
  env.files.upload = async (p) => { fresh = await make(); env.files.upload = up; return up(p); };
  const { payNo } = await payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip(), rid: 'race2aaaa' }));
  const mine = docs[`${S}/private/paylink/members/BP-0001`];
  assert.strictEqual(mine.usedNo, payNo, 'the proof is noted');
  assert.deepStrictEqual(await adminPayLink(admin({ op: 'status', bp: 'BP-0001' })), { until: fresh.until, by: 'Full Admin' }, 'status still sees the new link');
  assert.strictEqual((await payLinkInfo(anyone({ token: fresh.token }))).bp, 'BP-0001');
  assert.deepStrictEqual(await adminPayLink(admin({ op: 'stop', bp: 'BP-0001' })), { stopped: true }, 'and Stop can stop it');
  assert.strictEqual(await refusal(payLinkInfo(anyone({ token: fresh.token }))), `failed-precondition|${NO_LINK}`);
});

test('M1: a proof that cannot be saved (amount, date, file) never touches the link; a failed save lets it go; a claim left half way ends', async () => {
  setup();
  const { token } = await make(), key = Object.keys(docs).find((k) => k.includes('/private/paylink/links/')), was = structuredClone(docs[key]);
  const bad = [[{ amount: 0 }, /check the amount/], [{ paidOn: '2099-01-01' }, /check the date/], [{ file: { type: 'image/png', data: btoa('<html>not a picture</html>') } }, /photo or a PDF/]];
  // Checked before the link is claimed: even while another attempt holds it, the answer is about the proof.
  docs[key] = { ...was, claim: 'another', claimAt: Date.now() };
  for (const [x, re] of bad) assert.match(await refusal(payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip(), ...x }))), re);
  docs[key] = structuredClone(was);
  for (const [x, re] of bad) assert.match(await refusal(payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip(), ...x }))), re);
  assert.deepStrictEqual(docs[key], was, 'not claimed, not changed');
  failUpload = true; await assert.rejects(payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip() })), /upload failed/); failUpload = false;
  assert.deepStrictEqual(docs[key], was, 'the claim is let go: the link is as it was');
  // A claim from an attempt that stopped half way (the function ended): the link waits, then works again after CLAIM_MS.
  docs[key] = { ...was, claim: 'gone', claimAt: Date.now() };
  assert.strictEqual(await refusal(payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip() }))), `failed-precondition|${NO_LINK}`);
  docs[key].claimAt = Date.now() - CLAIM_MS - 1;
  assert.ok((await payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip() }))).payNo);
  assert.ok(!(key in docs), 'used up');
  assert.strictEqual(await claimLink(env.db.doc(key), 'x'), null);
});

test('M1 for the buddy link too: stopped by a new link during a failed save, it stays stopped; the 6 months still count', async () => {
  setup();
  const me = { auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp: 'BP-0001' } }, data: {} };
  const a = (await memberBuddy(me)).token;
  // A proof that cannot be saved is refused before the link is claimed (here another attempt holds it).
  const key = Object.keys(docs).find((k) => k.includes('/private/buddy/links/')), was = structuredClone(docs[key]);
  docs[key] = { ...was, claim: 'another', claimAt: Date.now() };
  assert.match(await refusal(buddyPay(anyone({ token: a, amount: 0, paidOn: today, from: 'Helper Invented', file: slip() }))), /check the amount/);
  docs[key] = was;
  let b;
  env.files.upload = async () => { b = (await memberBuddy(me)).token; throw new Error('upload failed'); };
  await assert.rejects(buddyPay(anyone({ token: a, amount: 75, paidOn: today, from: 'Helper Invented', file: slip() })), /upload failed/);
  env.files.upload = async (p) => { ups.push(p); };
  await assert.rejects(buddyPay(anyone({ token: a, amount: 75, paidOn: today, from: 'Helper Invented', file: slip(2) })), /does not work/);
  const { payNo } = await buddyPay(anyone({ token: b, amount: 75, paidOn: today, from: 'Helper Invented', file: slip(3) }));
  assert.strictEqual(docs[`${S}/private/buddy/members/BP-0001`].usedNo, payNo);
});

test('L1, L2: no internet address shares one count (never no limit); a made-up society writes nothing', async () => {
  setup();
  let ok = 0;
  for (let i = 0; i < LOOKS_PER_IP + 2; i++) if (await dailyIpTry('demo', 'paylinkip', '', NOW, LOOKS_PER_IP)) ok += 1;
  assert.strictEqual(ok, LOOKS_PER_IP);
  const { token } = await make();
  assert.strictEqual(await refusal(payLinkInfo({ auth: null, data: { sid: 'demo', token }, ip: '' })), 'failed-precondition|Too many tries today. Please try again tomorrow.');
  const before = Object.keys(docs).length;
  assert.strictEqual(await refusal(payLinkInfo(anyone({ sid: 'no-such-society', token }))), `failed-precondition|${NO_LINK}`);
  assert.match(await refusal(buddyInfo(anyone({ sid: 'no-such-society', token: 'a'.repeat(20) }))), /^failed-precondition\|This link does not work/);
  assert.strictEqual(Object.keys(docs).length, before, 'no limit record for a society that does not exist');
});

test('L4: what a file is comes from its first bytes: any photo or PDF is taken, kept as what it really is; anything else is refused', () => {
  const b = (x) => Uint8Array.from(x, (c) => c.charCodeAt(0));
  const kinds = [['\xff\xd8\xff\xe0rest', 'image/jpeg'], ['\x89PNG\r\n\x1a\nrest', 'image/png'], ['RIFF\0\0\0\0WEBPVP8 ', 'image/webp'], ['%PDF-1.7', 'application/pdf'], ['\r\n%PDF-1.4', 'application/pdf']];
  for (const br of ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx']) kinds.push([`\0\0\0\x18ftyp${br}`, 'image/heic']);
  for (const br of ['mif1', 'msf1']) kinds.push([`\0\0\0\x18ftyp${br}`, 'image/heif']);
  for (const [x, t] of kinds) assert.strictEqual(sniffType(b(x)), t, JSON.stringify(x));
  for (const x of ['<html><script>', 'RIFF\0\0\0\0AVI ', 'GIF89a', 'MZ\x90\0', '\0\0\0\x18ftypavif', '\0\0\0\x18ftypisom', '']) assert.strictEqual(sniffType(b(x)), '', JSON.stringify(x));
  // A photo whose name or type does not match what it is (phones do this): taken, and kept with the extension and type it really has.
  const f = (x, type) => takeFile({ type, data: btoa(x) }, 1e6, 'too big');
  const keptAs = (r) => [r.type, r.ext];
  assert.deepStrictEqual(keptAs(f('RIFF\0\0\0\0WEBPVP8 x', 'image/jpeg')), ['image/webp', '.webp'], 'a WebP named .jpg');
  assert.deepStrictEqual(keptAs(f('\x89PNG\r\n\x1a\nx', 'image/jpeg')), ['image/png', '.png'], 'a PNG named .jpg');
  assert.deepStrictEqual(keptAs(f('\xff\xd8\xff\xe0x', 'image/png')), ['image/jpeg', '.jpg'], 'a JPEG labelled PNG');
  assert.deepStrictEqual(keptAs(f('\0\0\0\x18ftypheicx', '')), ['image/heic', '.heic'], 'a HEIC with no type');
  assert.deepStrictEqual(keptAs(f('%PDF-1.4 x', 'application/octet-stream')), ['application/pdf', '.pdf']);
  assert.throws(() => f('<html>x</html>', 'application/pdf'), /Please use a photo or a PDF file\./);
  assert.throws(() => checkSlip({ amount: 75, paidOn: today, file: { type: 'application/pdf', data: btoa('MZ not a pdf') } }), /Please use a photo or a PDF file\./);
});

test('L4: a member\'s proof that is a WebP named as a JPEG is saved as a WebP', async () => {
  setup();
  const { token } = await make(), up = [];
  env.files.upload = async (p, buf, type) => { up.push([p, type]); };
  const { payNo } = await payLinkPay(anyone({ token, amount: 75, paidOn: today, file: { type: 'image/jpeg', data: btoa('RIFF\0\0\0\0WEBPVP8 made up') } }));
  assert.strictEqual(up.length, 1);
  assert.match(up[0][0], new RegExp(`${payNo} BP-0001\\.webp$`));
  assert.strictEqual(up[0][1], 'image/webp');
  assert.match(docs[`${S}/payments/${payNo}`].file, /\.webp$/);
});

test('M1: a claim lasts longer than a save can run, and a saved proof uses the link up whoever holds the claim now', async () => {
  assert.ok(CLAIM_MS >= 7 * 60e3, 'longer than an edge function can run');
  setup();
  const { token } = await make(), key = Object.keys(docs).find((k) => k.includes('/private/paylink/links/'));
  docs[key] = { ...docs[key], claim: 'stalled', claimAt: Date.now() - 3 * 60e3 }; // a save that stalled 3 minutes ago
  assert.strictEqual(await refusal(payLinkPay(anyone({ token, amount: 75, paidOn: today, file: slip() }))), `failed-precondition|${NO_LINK}`, 'still held');
  docs[key].claim = 'later'; // a later attempt took it over
  await useLink(env.db.doc(key));
  assert.ok(!(key in docs), 'the first save, finishing, still uses the link up');
});

test('L5: no link for a family dealing with a death or a member who asked to leave; limited admins see no pay-link buttons', async () => {
  setup({ [`${S}/requests/R-0001`]: { no: 'R-0001', bp: 'BP-0001', status: 'pending' } });
  assert.match(await refusal(adminPayLink(admin({ op: 'make', bp: 'BP-0001' }))), /BP-0001's family is dealing with a death\. Please phone them instead of sending a pay link\./);
  setup({ [`${S}/pledges/BP-0001`]: { bp: 'BP-0001', choice: 'leave', at: ago(1) } });
  assert.match(await refusal(adminPayLink(admin({ op: 'make', bp: 'BP-0001' }))), /BP-0001 asked to leave\. Please speak to them instead of sending a pay link\./);
  assert.strictEqual(Object.keys(docs).filter((k) => k.includes('/private/paylink/')).length, 0);
  const r = { bp: 'BP-0001', n: 'Jabu', s: 'Invented', callId: 'L-0001', day: 2, owes: ['L-0001'] };
  assert.ok(!/data-rpl/.test(remindLine(r, 'https://wa.me/27720000001', false, false)), 'limited: no "+ Pay link"');
  assert.match(remindLine(r, 'https://wa.me/27720000001', false, true), /data-rpl/);
  const ht = readFileSync(new URL('../../web/admin/holdtalk.js', import.meta.url), 'utf8');
  assert.match(ht, /const linkBit = \(r\) => \(r\.kind === 'leave' \|\| !full\(\) \? ''/, 'On hold: "Add their own pay link" only for full admins');
});

test('the page gets only the four bank details; the nightly run deletes expired link records', async () => {
  setup();
  docs[S].bank = { bank: 'Test Bank', accountName: 'Demo Society', accountNumber: '000', branchCode: '470010', note: 'kept for admins only', signatories: ['Invented Person'] };
  const { token } = await make();
  assert.deepStrictEqual((await payLinkInfo(anyone({ token }))).bank, { bank: 'Test Bank', accountName: 'Demo Society', accountNumber: '000', branchCode: '470010' });
  docs[`${S}/private/paylink/links/old`] = { bp: 'BP-0002', exp: NOW - 1 };
  docs[`${S}/private/buddy/links/old`] = { bp: 'BP-0002', exp: NOW - DAY };
  assert.strictEqual(await trimLinks('demo', NOW), 2);
  assert.deepStrictEqual(Object.keys(docs).filter((k) => k.includes('/links/')).map((k) => k.split('/')[3]), ['paylink'], 'only the live link is left');
  assert.match(readFileSync(new URL('../../supabase/functions/api/lib/daily.js', import.meta.url), 'utf8'), /await trimLinks\(sid, now\)/);
});
