// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.125.0: a shared phone. One member's sign-in ends, or they sign out, and the next one signs in on the same open page: nothing read, kept or
// under way for the first one is ever shown to, told to or sent for the second. The page's own functions run here, cut from app.js. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { meTrouble } from '../../web/member/saved.js';

const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
const A = 'BP-9001', B = 'BP-9002', wait = () => new Promise((r) => setTimeout(r, 0));
/** One top-level function or const of the page, as it is written there. */
const cut = (name) => {
  const i = app.search(new RegExp(`^(?:const ${name} =|(?:async )?function ${name}\\()`, 'm')); assert.ok(i >= 0, name);
  const lines = app.slice(i).split('\n'); let j = 1;
  for (; j < lines.length; j++) { try { new Function(lines.slice(0, j).join('\n')); break; } catch { /* not the whole of it yet */ } }
  return lines.slice(0, j).join('\n');
};
const PAGE = ['stillFor', 'myAcct', 'checkMember', 'forgetMember', 'dropSignIn', 'loadAcct', 'keptOwing', 'loadMe', 'meState', 'famAcct', 'myRequests', 'loadBoost', 'loadHelped', 'renderHistory', 'outboxSave'];
/** Every module value of the page that forgetMember clears, filled with the first member's own. */
const THEIRS = ['SHARED', 'WHOSE', 'ME', 'ME_ERR', 'ACCT', 'HOME_RUN', 'PRE', 'MELOAD', 'MYREQ', 'QUIET', 'HOME_SEEN', 'HOME_OWES', 'BOOST', 'BOOST_PICK', 'BOOST_GAVE', 'HELPER', 'HELPED', 'PAY_READ', 'PAY_FIRST', 'PAY_ONE', 'PAY_ONLY_HELP',
  'PAY_REDRAW', 'OWED', 'OWED_TOTAL', 'ROOM', 'BOOST_ASKS', 'SAME_SAID', 'FAM', 'FAM_ERR', 'REQS', 'REP_NO', 'REP_HTML', 'REP_WANT', 'REP_OPEN', 'REP_LIST', 'REP_Y'];
/** The page with a made-up server: each read waits until the test answers it (s.answer(what, bp)). s: the page's own values and functions. */
function phone() {
  const els = {}, el = (hide) => ({ innerHTML: '', textContent: '', value: '', hide, classList: { add() { this.e.hide = true; }, remove() { this.e.hide = false; }, contains() { return this.e.hide; }, toggle(_, on) { this.e.hide = on; } } });
  const $ = (id) => { if (!els[id]) { els[id] = el(false); els[id].classList.e = els[id]; } return els[id]; };
  const asked = [], ask = (what, bp, value) => new Promise((ok, bad) => asked.push({ what, bp, ok: () => ok(value), bad }));
  const pays = (bp) => [{ docs: [] }, { docs: [{ data: () => ({ no: `P of ${bp}`, bp, status: 'confirmed' }) }] }, { sid: 's', list: [] }];
  const server = { memberRequests: (bp) => ({ requests: [{ no: `C of ${bp}` }] }), memberBoost: (bp) => ({ asks: [], mine: [{ no: bp }], beads: [bp], families: [{ no: bp }] }) };
  const state = {
    WHOSE: '', ME: null, ACCT: null, HOME_RUN: null, PRE: null, CLOSED: null, MELOAD: null, MYREQ: null, SOC: { boost: {} }, FAM_RUN: 0, PAY_RUN: 0, REQ_SEQ: 0, FAM_ERR: null, HELPED: [], NEXT: 'home', SID: 's', db: 0, OUTBOX: 'o', els, $, asked, box: {},
    member: { token: '', viewing: '', get bp() { return this.token; }, signOut() { this.token = ''; } },
    document: { activeElement: null, body: { classList: { remove() {} } }, querySelector: () => el(false) },
    localStorage: { getItem: () => state.box.o || null, setItem: (k, v) => { state.box[k] = v; } }, outboxRaw: () => null, savedPayAdd: (_, x) => JSON.stringify(x),
    readAcct: (bp) => ask('account', bp, pays(bp)), call: (fn) => ask(fn, state.member.bp, server[fn](state.member.bp)), doc: (_, path) => path.split('/').pop(), getDoc: (bp) => ask('record', bp, { data: () => ({ bp, name: `Name ${bp}` }) }),
    loadSociety: async () => {}, joinedInTime: () => true, outReason: () => '', meTrouble, mask: String, endedLine: (x) => { state.ended = x; }, historyList: () => state.ACCT.payments, newestPayment: (list) => list[0], payRow: (p) => p.no, esc: String,
    // The first member's answer comes at last, or the read fails.
    async answer(what, bp) { const i = asked.findIndex((x) => x.what === what && x.bp === bp); assert.ok(i >= 0, `${what} was not asked for ${bp}`); asked.splice(i, 1)[0].ok(); await wait(); await wait(); },
    async signIn(bp) { state.member.token = bp; state.ME = null; const run = state.meState(); await wait(); await state.answer('record', bp); return run; }, // as b-signin does: ME = null; needMember
  };
  const none = () => {}, env = new Proxy(state, { has: (_, k) => typeof k === 'string' && !(k in globalThis && !(k in state)), get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : none) });
  new Function('env', `with (env) { ${PAGE.map(cut).join('\n')}\n${PAGE.map((n) => `this.${n} = ${n};`).join('')} }`).call(state, env);
  return state;
}

test('way 1: the sign-in ended with the page open, and the next member signs in straight to My Family', async () => {
  const p = phone(); assert.strictEqual(await p.signIn(A), 'ok');
  let run = p.loadAcct(); await p.answer('account', A); await run; assert.strictEqual(p.myAcct().payments[0].bp, A);
  p.member.token = ''; // the token getter signs out by itself: nothing else on the page is told
  assert.strictEqual(await p.signIn(B), 'ok');
  assert.deepStrictEqual([p.ME.bp, p.ACCT, p.myAcct()], [B, null, null], 'nothing of the first one is left');
  run = p.famAcct(); await wait(); assert.strictEqual(p.myAcct(), null, 'nobody is called supported from the first one\'s payments');
  await p.answer('account', B); await run; assert.strictEqual(p.myAcct().payments[0].bp, B, 'read for the one who is here');
});

test('way 2: signed out while the account is read, and the next member signs in: the late answer is not kept', async () => {
  for (const first of [A, B]) { // the first one's answer comes before, or after, the second one's own
    const p = phone(); await p.signIn(A);
    const old = p.loadAcct(); await wait(); p.dropSignIn(); await p.signIn(B);
    const own = p.loadAcct(); await wait();
    await p.answer('account', first); assert.ok(first === A ? p.ACCT === null : p.ACCT.payments[0].bp === B);
    await p.answer('account', first === A ? B : A); await own;
    assert.deepStrictEqual([await old, p.ACCT.bp, p.myAcct().payments[0].bp], [null, B, B]);
  }
});

test('an account that is not this member\'s counts as none, wherever it came from', () => {
  const p = phone(); p.ACCT = { bp: A, payments: [] };
  assert.strictEqual(p.myAcct(), null); p.ME = { bp: B }; assert.strictEqual(p.myAcct(), null); p.ME = { bp: A }; assert.ok(p.myAcct());
  const code = app.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').match(/^.*\bACCT\b.*$/gm).map((x) => x.replace(/ACCT = (?:null|\{ bp,)/g, '')).filter((x) => /\bACCT\b/.test(x));
  assert.deepStrictEqual(code.map((x) => x.trim()), ['return ACCT;', 'const myAcct = () => (ACCT && ME && ACCT.bp === ME.bp ? ACCT : null);'].reverse(), 'read through myAcct only');
});

test('the record: the next member never gets the one being read for the member before, and is not signed out by it', async () => {
  const p = phone(); p.member.token = A; const old = p.meState(); await wait();
  p.member.token = B; const own = p.meState(); await wait();
  await p.answer('record', A); assert.strictEqual(p.ME, null);
  await p.answer('record', B); assert.deepStrictEqual([await old, await own, p.ME.bp, p.member.token], ['ok', 'ok', B, B]);
  // The read for the one before fails after the next one signed in: the phone stays signed in.
  const q = phone(); q.member.token = A; const bad = q.meState(); await wait(); q.member.token = B;
  q.asked.find((x) => x.what === 'record').bad(Object.assign(new Error('no'), { code: 'permission-denied' })); await wait(); await q.answer('record', B);
  assert.deepStrictEqual([await bad, q.member.token, q.ME.bp, q.ended], ['ok', B, B, undefined]);
  // Refused while it is still theirs: signed out, as before.
  const r = phone(); r.member.token = A; const out = r.meState(); await wait(); r.asked.find((x) => x.what === 'record').bad(Object.assign(new Error('no'), { code: 'permission-denied' }));
  assert.deepStrictEqual([await out, r.member.token], ['out', '']);
});

test('requests, help to finish and the families helped: a late answer is not kept for the next member', async () => {
  for (const [ask, start, kept] of [['memberRequests', (p) => p.myRequests(), (p) => p.MYREQ], ['memberBoost', (p) => p.loadBoost(), (p) => (p.HELPER.bp || p.BOOST.mine.length ? p.BOOST : null)], ['memberBoost', (p) => p.loadHelped([{ boost: 1 }]), (p) => p.HELPED[0] || null]]) {
    const p = phone(); await p.signIn(A); const run = start(p); await wait(); p.dropSignIn(); await p.signIn(B); await p.answer(ask, A); await run;
    assert.strictEqual(kept(p), null, ask);
    const own = start(p); await wait(); await p.answer(ask, B); await own; assert.ok(JSON.stringify(kept(p)).includes(B), 'their own is');
  }
});

test('Your payments: a list still being read is not drawn for the next member', async () => {
  const p = phone(); await p.signIn(A); p.grieving = async () => false;
  const run = p.renderHistory(); await wait(); p.dropSignIn(); await p.signIn(B); await p.answer('account', A); await run;
  assert.strictEqual(p.els['hist-list'].innerHTML, '');
  const own = p.renderHistory(); await wait(); await p.answer('account', B); await own; assert.match(p.els['hist-list'].innerHTML, new RegExp(`P of ${B}`));
});

test('everything kept for a member goes when the sign-in ends or another member signs in; a refresh of their own record keeps it', async () => {
  const src = cut('forgetMember'), empty = (v) => !v || (typeof v === 'function') || (Array.isArray(v) ? !v.length : typeof v === 'object' && Object.values(v).every((x) => !x || (Array.isArray(x) && !x.length)));
  for (const name of THEIRS) assert.match(src, new RegExp(`\\b${name}\\b`), name);
  const fill = (p) => { for (const n of THEIRS) if (!['WHOSE', 'ME', 'MELOAD'].includes(n)) p[n] = ['theirs']; p.$('acct').innerHTML = p.$('homeref').innerHTML = 'theirs'; p.$('fr-n').value = 'theirs'; };
  const left = (p) => THEIRS.filter((n) => !['WHOSE', 'ME', 'PRE'].includes(n) && !empty(p[n])).concat(['acct', 'homeref'].filter((id) => p.$(id).innerHTML), p.$('fr-n').value ? 'fr-n' : []);
  let p = phone(); await p.signIn(A); fill(p); p.dropSignIn(); assert.deepStrictEqual(left(p), [], 'signed out'); assert.strictEqual(p.WHOSE, '');
  p = phone(); await p.signIn(A); fill(p); p.member.token = ''; assert.strictEqual(await p.meState(), 'none'); assert.deepStrictEqual(left(p), [], 'ended by itself');
  p = phone(); await p.signIn(A); fill(p); await p.signIn(B); assert.deepStrictEqual(left(p), [], 'another member');
  p = phone(); await p.signIn(A); fill(p); p.REP_WANT = 'C-9001'; await p.signIn(A); assert.strictEqual(p.REP_WANT, 'C-9001', 'the same member: kept');
  // A slip shared into the app before anyone was signed in waits for the sign-in.
  p = phone(); p.SHARED = 'slip'; p.dropSignIn(); await p.signIn(A); assert.strictEqual(p.SHARED, 'slip');
  // A super admin viewing: the page says the viewing has ended, as before.
  p = phone(); await p.signIn(A); p.member.viewing = A; p.member.token = ''; p.checkMember(); assert.strictEqual(p.WHOSE, A);
});

test('money: a payment is kept for the member who paid it, and nothing is sent or signed in for another', async () => {
  const p = phone(); await p.signIn(B); assert.ok(p.outboxSave({ rid: 'r' }, 0, A)); assert.strictEqual(JSON.parse(p.box.o).bp, A);
  const from = (a, b) => { const i = app.indexOf(a); assert.ok(i >= 0, a); return app.slice(i, app.indexOf(b, i)); };
  const pay = from("$('b-pay').onclick", '\n};'), rep = from("$('b-report').onclick", '\n};'), code = from("$('b-me-code').onclick", '\n};'), own = from("$('ownq-yes').onclick", '\n  };');
  assert.match(pay, /const file = await readFile\('pay'\);\n\s+if \(!stillFor\(bp\)\) return;/); assert.match(pay, /outboxSave\(data, meant, bp\)/);
  assert.match(pay, /if \(!stillFor\(bp\)\) return;\n\s+clearPick\('pay'\); SHARED = null;\n\s+const quiet = await grieving\(\); if \(!stillFor\(bp\)\) return;/);
  assert.match(rep, /if \(!stillFor\(bp\)\) return;[^\n]*\n\s+const r = await run\('submitRequest'/);
  assert.match(code, /if \(!stillFor\(bp\)\) return;[^\n]*\n\s+member\.set\(/); assert.match(own, /OWNQ\.who !== w\) return;[^\n]*\n\s+member\.set\(/);
  assert.match(cut('outboxSend'), /\(member\.bp && member\.bp !== o\.bp\)\) break;/);
  assert.match(app, /st\.v === 'done' && DONE_FOR !== WHOSE \? 'home'/, 'Back never opens "Payment received" of the member before');
});
