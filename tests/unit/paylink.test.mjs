// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.81.0 (the owner, 24 Dec 2026), each member's own pay link (paylink.js): a full admin makes it, the member opens it without a code
// and sends one proof. Every safety rule has its own test here: the token, the hash, the 14 days, the limit for one internet address,
// one refusal for every link that does not work, the little the page is told, nobody else's data, one proof as the member's own
// payment waiting for a check, the activity log, never Claude, a new link stops the old one, Stop, and no address leaking. Made-up data.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminPayLink, payLinkInfo, payLinkPay, newPayToken, TOKEN_LEN, LINK_DAYS, LOOKS_PER_IP } from '../../supabase/functions/api/lib/paylink.js';
import { memberBuddy } from '../../supabase/functions/api/lib/buddy.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { remindMsg, holdMsg, payLinkMsg, ownLine } from '../../web/admin/remindmsg.js';
import { remindLine } from '../../web/admin/flags.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), today = new Date(NOW + 2 * 36e5).toISOString().slice(0, 10);
const NO_LINK = 'This link does not work any more. Please ask an admin for a new one.';
const FULL = 'full@test.local', LIMITED = 'limited@test.local';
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
    ...extra,
  };
  env.db = memDb(docs); env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async (p) => { if (failUpload) throw new Error('upload failed'); ups.push(p); } };
};
const admin = (data, email = FULL) => ({ auth: { token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
// Each look comes from its own internet address unless a test says otherwise (the limit is tested on its own).
const anyone = (data, ip = `10.0.0.${++ipN % 250}`) => ({ auth: null, data: { sid: 'demo', ...data }, ip });
const make = async (bp = 'BP-0001') => { const r = await adminPayLink(admin({ op: 'make', bp })); return { ...r, token: r.url.split('?pay=')[1] }; };
const slip = (n = 1) => ({ type: 'image/png', data: btoa('slip ' + n) });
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
  assert.deepStrictEqual(Object.keys(docs[keys[0]]).sort(), ['bp', 'exp']);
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
  assert.strictEqual(ownLine(link), `Your own pay page (no code needed): ${link.url}\nIt shows what you owe and where to send your proof. It works until Thu, 7 Jan 2027. Please keep it to yourself.`);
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
