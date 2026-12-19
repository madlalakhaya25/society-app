// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.22.5: a sign-in saved on a phone that can no longer be used. On 14 December an admin gave a member a new secret code, which
// ends every "This is my own phone" sign-in made with the old code (the code's version, cv, in the member record and the token).
// The phone kept the old sign-in: Home showed the signed-in tiles without the account card, My details said "You do not have access
// to that", and the invite link and the one-time sign-in link were ignored because the phone counted as signed in.
//   - The server's answer, end to end: the real api (app.js handle, in memory) refuses a stale kept sign-in, and the page's
//     backend.js turns that into permission-denied with the message the member saw. saved.js says: sign out ('out'), and why ('code').
//   - No connection (or a problem on our side) is 'retry': the member stays signed in and is offered Try again.
//   - Invite links (/?bp=…, and /?bp=…&k=… for the one-time link) on a phone already signed in (saved.js linkPlan).
//   - The page uses all of this on Home, on My details and the other signed-in tiles, and for both links (app.js).
// Made-up society, BP numbers and tokens only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { meTrouble, linkPlan, outReason, sameBp, tokenClaims } from '../../web/member/saved.js';

const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SID = 'demo', S = `societies/${SID}`, BP = 'BP-0990', OTHER = 'BP-0991';
const NO_ACCESS = 'You do not have access to that. If this is a mistake, sign in again or ask an admin.';

/* ---------- a tiny in-memory database for the real api (the same shape as in partundo.test.mjs) ---------- */
function memDb(d) {
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in d, data: () => (path in d ? structuredClone(d[path]) : undefined), ref: { path } });
  const write = (path, v, merge) => { d[path] = merge && d[path] ? { ...d[path], ...v } : { ...v }; };
  const query = (path, filters = [], n = Infinity) => ({
    where: (f, op, v) => query(path, [...filters, [f, op, v]], n), limit: (k) => query(path, filters, k), orderBy: () => query(path, filters, n),
    get: async () => ({ docs: Object.keys(d).filter((p) => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1)
      .filter((p) => filters.every(([f, op, v]) => d[p][f] === v)).slice(0, n).map(snap) }),
  });
  let auto = 0;
  return {
    doc: (path) => ({ path, get: async () => snap(path), set: async (v, o) => write(path, v, o && o.merge), update: async (v) => write(path, v, true) }),
    collection: (path) => ({ ...query(path), add: async (v) => write(`${path}/a${++auto}`, v) }),
    getAll: async (...refs) => refs.map((x) => snap(x.path)),
  };
}

/* ---------- the member page's backend.js, in Node: storage, the address and the network are stand-ins ---------- */
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() }; };
for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(globalThis, k, { value: mem(), configurable: true, writable: true });
globalThis.location = { hostname: 'localhost', search: '', hash: '', pathname: '/', href: 'http://localhost/' };
const web = await import('../../web/member/backend.js?savedsignin');
const { env } = await import('../../supabase/functions/api/lib/core.js');
const { handle } = await import('../../supabase/functions/api/lib/app.js');
const { signMemberToken } = await import('../../supabase/functions/api/lib/signin.js');

let docs, net = 'server', seen = [];
globalThis.fetch = async (url, opts = {}) => {
  seen.push(opts.headers || {});
  if (net === 'down') throw new TypeError('Failed to fetch');
  if (net === '503') return new Response('', { status: 503 });
  return handle(new Request('http://127.0.0.1:54321/functions/v1/api', { method: 'POST', headers: opts.headers, body: opts.body }));
};
test.beforeEach(() => {
  net = 'server'; seen = [];
  localStorage.clear(); sessionStorage.clear();
  env.secret = async () => 'unit-test-secret';
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    // A member whose record is fine (active, joining fee paid, privacy accepted); cv 0 until a new code is given.
    [`${S}/members/${BP}`]: { bp: BP, name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, popia: { version: '1' }, cv: 0 },
    [`${S}/members/${OTHER}`]: { bp: OTHER, name: 'Also', surname: 'Madeup', status: 'active', regFee: { status: 'paid' }, popia: { version: '1' }, cv: 0 },
  };
  env.db = memDb(docs);
});
/**
 * "This is my own phone" (trusted, kept in localStorage) or a 12-hour sign-in (sessionStorage), as the page keeps it. Both carry the
 * code's version (cv) since 2.29.0; old: a 12-hour sign-in made before 2.29.0, without it.
 */
async function signedIn(bp, trusted, { old = false } = {}) {
  const token = await signMemberToken({ role: 'member', sid: SID, bp, ...(old ? {} : { cv: Number(docs[`${S}/members/${bp}`].cv) || 0 }), ...(trusted ? { trusted: true } : {}) }, Date.now(), trusted);
  web.member.set(token, trusted);
  return token;
}
const loadMe = (bp) => web.getDoc(web.doc(web.db, `${S}/members/${bp}`)).then((s) => s.data() || null);
const giveNewCode = (bp) => { docs[`${S}/members/${bp}`].cv += 1; }; // what adminMember op 'code', adminSendInvite and memberChangeCode do

test('a kept sign-in that still works loads the member (no change)', async () => {
  await signedIn(BP, true);
  assert.strictEqual((await loadMe(BP)).name, 'Made');
  assert.ok(seen[0]['x-member-token'], 'the saved sign-in is sent');
});

test('BP-0360\'s case: after a new secret code the server refuses the kept sign-in with permission-denied and the "no access" message; the page signs out and says the code was changed', async () => {
  const token = await signedIn(BP, true);
  giveNewCode(BP);
  let err = null;
  try { await loadMe(BP); } catch (e) { err = e; }
  assert.ok(err, 'the read is refused');
  assert.strictEqual(err.code, 'permission-denied', 'the code the page receives for a stale kept sign-in');
  assert.strictEqual(err.message, NO_ACCESS, 'the message the member saw on My details');
  assert.ok(!err.network);
  assert.ok(web.member.token, 'backend.js keeps the token on permission-denied: the page must sign out itself');
  assert.strictEqual(meTrouble(err), 'out');
  assert.strictEqual(outReason(token, err), 'code', '"Your secret code was changed…"');
  // The society itself is refused the same way (loadMe reads it first).
  await assert.rejects(web.getDoc(web.doc(web.db, S)), (e) => e.code === 'permission-denied');
});

test('a member who left, and a token from another society, are refused the same way (signed out)', async () => {
  const token = await signedIn(BP, true);
  docs[`${S}/members/${BP}`].status = 'left';
  const e1 = await loadMe(BP).catch((e) => e);
  assert.strictEqual(meTrouble(e1), 'out');
  assert.strictEqual(outReason(token, e1), 'code');
  docs[`${S}/members/${BP}`].status = 'active';
  const t2 = await signMemberToken({ role: 'member', sid: 'other-society', bp: BP }, Date.now(), false);
  web.member.set(t2, false);
  const e2 = await loadMe(BP).catch((e) => e);
  assert.strictEqual(e2.code, 'permission-denied');
  assert.strictEqual(meTrouble(e2), 'out');
  assert.strictEqual(outReason(t2, e2), 'ended', 'not a kept sign-in: "Your sign-in on this phone has ended"');
});

test('2.29.0: a 12-hour sign-in is ended by a new code too (one from before 2.29.0 lasts its 12 hours); a record that is not there is signed out', async () => {
  const token = await signedIn(BP, false);
  giveNewCode(BP);
  const e = await loadMe(BP).catch((x) => x);
  assert.strictEqual(e.code, 'permission-denied', 'refused like a kept sign-in');
  assert.strictEqual(meTrouble(e), 'out');
  assert.strictEqual(outReason(token, e), 'code', '"Your secret code was changed…"');
  await signedIn(BP, false, { old: true });
  assert.strictEqual((await loadMe(BP)).name, 'Made', 'a 12-hour sign-in from before 2.29.0 (no cv) keeps working until it ends');
  docs[`${S}/members/${BP}`].status = 'left';
  assert.strictEqual(meTrouble(await loadMe(BP).catch((x) => x)), 'out', 'but not once the member left');
  docs[`${S}/members/${BP}`].status = 'active';
  delete docs[`${S}/members/${BP}`];
  const e3 = await loadMe(BP).catch((x) => x);
  assert.strictEqual(e3.code, 'permission-denied', 'no record: refused, as for a member who left');
  assert.strictEqual(meTrouble(e3), 'out', 'no record: signed out');
  assert.strictEqual(meTrouble(null), 'out');
});

test('no connection, or a problem on our side: try again, and the member stays signed in', async () => {
  await signedIn(BP, true);
  net = 'down';
  const e1 = await loadMe(BP).catch((e) => e);
  assert.ok(e1.network);
  assert.strictEqual(meTrouble(e1), 'retry');
  net = '503';
  const e2 = await loadMe(BP).catch((e) => e);
  assert.ok(e2.network);
  assert.strictEqual(meTrouble(e2), 'retry');
  assert.ok(web.member.token, 'still signed in');
  for (const code of ['unavailable', 'internal', 'resource-exhausted', 'deadline-exceeded', 'invalid-argument', '']) assert.strictEqual(meTrouble(Object.assign(new Error('x'), { code })), 'retry', code);
  for (const code of ['permission-denied', 'unauthenticated', 'not-found']) assert.strictEqual(meTrouble(Object.assign(new Error('x'), { code })), 'out', code);
  assert.strictEqual(meTrouble(Object.assign(new Error('x'), { code: 'permission-denied', network: true })), 'retry', 'the network decides first');
});

test('outReason and tokenClaims read the token without trusting it for anything else', () => {
  const tok = (c) => 'm.' + Buffer.from(JSON.stringify(c)).toString('base64url') + '.sig';
  assert.deepStrictEqual(tokenClaims(tok({ bp: BP, trusted: true })), { bp: BP, trusted: true });
  assert.deepStrictEqual(tokenClaims('nonsense'), {});
  const pd = { code: 'permission-denied' }, un = { code: 'unauthenticated' };
  assert.strictEqual(outReason(tok({ bp: BP, trusted: true }), pd), 'code');
  assert.strictEqual(outReason(tok({ bp: BP, trusted: true }), un), 'code');
  assert.strictEqual(outReason(tok({ bp: BP }), pd), 'ended', 'a 12-hour sign-in from before 2.29.0');
  assert.strictEqual(outReason(tok({ bp: BP, cv: 2 }), pd), 'code', '2.29.0: every sign-in carries cv');
  assert.strictEqual(outReason(tok({ bp: BP, trusted: true }), null), 'ended', 'no record: not about the code');
  assert.strictEqual(outReason('nonsense', pd), 'ended');
});

test('invite links on a phone that is already signed in (linkPlan)', () => {
  const k = 'abcdefghjkmnpqrstuvw';
  // Not signed in: as before.
  assert.strictEqual(linkPlan({ link: BP, k: '', signedAs: '', state: 'none' }), 'signin');
  assert.strictEqual(linkPlan({ link: BP, k, signedAs: '', state: 'none' }), 'link');
  // BP-0360's case: the saved sign-in is for the same member but refused (stale code): signed out, and both links open their screen.
  assert.strictEqual(linkPlan({ link: BP, k: '', signedAs: BP, state: 'out' }), 'signin');
  assert.strictEqual(linkPlan({ link: BP, k, signedAs: BP, state: 'out' }), 'link');
  // Refused, another member: the same.
  assert.strictEqual(linkPlan({ link: BP, k: '', signedAs: OTHER, state: 'out' }), 'signin');
  assert.strictEqual(linkPlan({ link: BP, k, signedAs: OTHER, state: 'out' }), 'link');
  // A working sign-in for the link's member: Home, as before (the one-time link is not needed).
  assert.strictEqual(linkPlan({ link: BP, k: '', signedAs: BP, state: 'ok' }), 'home');
  assert.strictEqual(linkPlan({ link: BP, k, signedAs: BP, state: 'ok' }), 'home');
  assert.strictEqual(linkPlan({ link: 'BP-00990', k: '', signedAs: 'bp-990', state: 'ok' }), 'home', 'the same number written differently');
  // A working sign-in for another member: ask.
  assert.strictEqual(linkPlan({ link: BP, k: '', signedAs: OTHER, state: 'ok' }), 'ask');
  assert.strictEqual(linkPlan({ link: BP, k, signedAs: OTHER, state: 'ok' }), 'ask');
  // No connection: we cannot tell, so the saved sign-in is kept; another member still asks.
  assert.strictEqual(linkPlan({ link: BP, k: '', signedAs: BP, state: 'retry' }), 'home');
  assert.strictEqual(linkPlan({ link: BP, k: '', signedAs: OTHER, state: 'retry' }), 'ask');
  assert.ok(sameBp('BP-0990', '990') && !sameBp('BP-0990', 'BP-0991') && !sameBp('', ''));
});

/* ---------- the page (app.js) uses this everywhere the half signed-in home came from ---------- */
const app = read('web/member/app.js');
const fnBody = (name) => { const i = app.indexOf(`function ${name}(`); assert.ok(i >= 0, name); const j = app.indexOf('\n}\n', i); return app.slice(i, j); };

test('Home, My details and every signed-in tile load the member through meState, which signs out a refused sign-in', () => {
  const me = fnBody('meState');
  assert.match(me, /meTrouble\(err\)/);
  assert.match(me, /st === 'out' && !member\.viewing\) \{ dropSignIn\(\); endedLine\(outReason\(tok, err\)\)/, 'signs out (never a super admin viewing) and says why');
  assert.match(fnBody('dropSignIn'), /member\.signOut\(\); ME = null; ACCT = null; MYREQ = null/);
  const home = fnBody('renderAcct');
  assert.match(home, /await meState\(\)/);
  assert.match(home, /st === 'out' && !member\.viewing\)\) return renderAcct\(\)/, 'Home is drawn again, signed out');
  assert.match(home, /acctRetry\(box\)/, 'no connection: Try again');
  assert.doesNotMatch(home, /await loadMe\(\)/);
  // My details (data-go="me"), Pay, My family, Report a death and Your payments all go through needMember.
  assert.match(read('web/member/index.html'), /id="mebtn" data-go="me"/);
  assert.match(app, /const MEMBER_ONLY = \['family', 'pay', 'report', 'history', 'me'\];/);
  assert.match(app, /else if \(MEMBER_ONLY\.includes\(v\)\) needMember\(v\)/);
  const need = fnBody('needMember');
  assert.match(need, /const st = await meState\(\);/);
  assert.match(need, /if \(st === 'retry'\) throw new Error\(t\('Could not load your account\. Check your connection and try again\.'\)\)/);
  assert.match(need, /if \(!ME\) \{ if \(member\.viewing\) return viewEnded\(\); renderAcct\(\); return needMember\(v\); \}/, 'signed out: the sign-in, never "You do not have access to that"');
  assert.doesNotMatch(need, /await loadMe\(\)/);
});

test('both invite links are checked with the server when the phone is signed in, never ignored', () => {
  const boot = app.slice(app.indexOf('/* An invite link carries only the BP number'));
  assert.match(boot, /if \(n && !member\.token\) openInvite\(bp, k\);\n\s+else if \(n && !member\.viewing\) inviteWhenSignedIn\(bp, k\)/);
  const inv = fnBody('inviteWhenSignedIn');
  assert.match(inv, /linkPlan\(\{ link: bp, k, signedAs: as, state: await meState\(\) \}\)/);
  assert.match(inv, /if \(plan === 'link' \|\| plan === 'signin'\) openInvite\(bp, k\);/);
  const open = fnBody('openInvite');
  assert.match(open, /if \(k\) \{ LINK = \{ bp, k \}; \$\('lk-bp'\)\.textContent = bp;[^}]*show\('link'\)/, '?k=: the last-4-digits screen');
  assert.match(open, /\$\('in-bp'\)\.value = bp;[^\n]*needMember\('home'\)/, '?bp=: the sign-in with the BP filled in');
  const ask = fnBody('askOther');
  assert.match(ask, /dropSignIn\(\); renderAcct\(\); openInvite\(bp, k\);/);
  for (const s of ['This phone is signed in as {bp}. The link is for {link}.', 'Sign out and use {link}', 'Stay as {bp}']) assert.ok(ask.includes(`t('${s}'`), s);
  // A super admin viewing a member keeps the old behaviour (the link is left alone, nothing is signed out).
  assert.match(boot, /!member\.viewing\) inviteWhenSignedIn/);
});

test('the page has the boxes, the new file is kept for offline use, and the saved copy is renewed', () => {
  const html = read('web/member/index.html');
  assert.strictEqual((html.match(/class="msg warn ended"/g) || []).length, 3, 'Home, sign-in and the link screen');
  assert.match(html, /id="otherbp"/);
  const sw = read('web/member/sw.js');
  assert.ok(JSON.parse(sw.match(/const SHELL = (\[[^\]]*\])/)[1].replace(/'/g, '"')).includes('saved.js'));
  assert.ok(Number(sw.match(/const V = 'v(\d+)';/)[1]) >= 43, 'the saved copy is renewed (v43 in 2.22.5, later releases go up)');
  assert.match(app, /import \{ meTrouble, linkPlan, outReason \} from '\.\/saved\.js';/);
});
