// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.125.0: a shared phone. One member's sign-in ends, or they sign out, and the next one signs in on the same open page: nothing read, kept or
// under way for the first one is ever shown to, told to or sent for the second. The page's own functions run here, cut from app.js. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { meTrouble, savedPays, savedPayAdd, savedPayDrop, savedPayTrouble } from '../../web/member/saved.js';

const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
const A = 'BP-9001', B = 'BP-9002', wait = () => new Promise((r) => setTimeout(r, 0));
/** One top-level function or const of the page, as it is written there. */
const cut = (name) => {
  const i = app.search(new RegExp(`^(?:const ${name} =|(?:async )?function ${name}\\()`, 'm')); assert.ok(i >= 0, name);
  const lines = app.slice(i).split('\n'); let j = 1;
  for (; j < lines.length; j++) { try { new Function(lines.slice(0, j).join('\n')); break; } catch { /* not the whole of it yet */ } }
  return lines.slice(0, j).join('\n');
};
const PAGE = ['pageOf', 'stillFor', 'myAcct', 'checkMember', 'forgetMember', 'forgetForms', 'leaveMember', 'pageNow', 'sender', 'answered', 'sendFailed', 'stopSend', 'sends', 'sentKey', 'sameRid', 'payForm', 'samePay', 'paySentElsewhere', 'wireLetters', 'endedLine', 'homeLine', 'dropSignIn', 'repForget', 'choosePick', 'outboxSend', 'outboxMine', 'outboxDrop', 'SAME_MS', 'loadAcct', 'keptOwing', 'loadMe', 'meState', 'famAcct', 'myRequests', 'loadBoost', 'loadHelped', 'renderHistory', 'outboxSave'];
/** What a tap runs, as it is written there: $('b-…').onclick = sends(async () => { … }); */
const tap = (start, end = '\n};') => { const i = app.indexOf(start); assert.ok(i >= 0, start); return app.slice(i, app.indexOf(end, i) + end.length); };
const TAPS = ['b-popia', 'b-fam', 'b-fr', 'b-pay', 'b-report', 'b-me-code', 'b-me-id'];
/** Every module value of the page that forgetMember clears, filled with the first member's own. */
const THEIRS = ['SHARED', 'WHOSE', 'ME', 'ME_ERR', 'ACCT', 'HOME_RUN', 'PRE', 'MELOAD', 'MYREQ', 'QUIET', 'HOME_SEEN', 'HOME_OWES', 'BOOST', 'BOOST_PICK', 'BOOST_GAVE', 'HELPER', 'HELPED', 'PAY_READ', 'PAY_FIRST', 'PAY_ONE', 'PAY_ONLY_HELP',
  'PAY_REDRAW', 'OWED', 'OWED_TOTAL', 'ROOM', 'BOOST_ASKS', 'SAME_SAID', 'FAM', 'FAM_ERR', 'REQS', 'REP_NO', 'REP_HTML', 'REP_WANT', 'REP_OPEN', 'REP_LIST', 'REP_Y'];
/** The page with a made-up server: each read waits until the test answers it (s.answer(what, bp)). s: the page's own values and functions. */
function phone() {
  const els = {}, el = (hide) => ({ innerHTML: '', textContent: '', value: '', hide, classList: { add() { this.e.hide = true; }, remove() { this.e.hide = false; }, contains() { return this.e.hide; }, toggle(_, on) { this.e.hide = on; } } });
  const $ = (id) => { if (!els[id]) { els[id] = { ...el(false), checked: true, dataset: {}, focus() {}, insertAdjacentHTML() {}, scrollIntoView() {}, querySelectorAll: (q) => (id === 'fam-rows' ? [{ querySelector: () => ({ value: 'x' }), querySelectorAll: () => [{ dataset: { f: 'name' }, value: 'Example' }] }] : []) }; els[id].classList.e = els[id]; } return els[id]; };
  const asked = [], ask = (what, bp, value, data) => new Promise((ok, bad) => asked.push({ what, bp, data, ok: () => ok(value), bad }));
  const pays = (bp) => [{ docs: [] }, { docs: [{ data: () => ({ no: `P of ${bp}`, bp, status: 'confirmed' }) }] }, { sid: 's', list: [] }];
  const server = { memberSaveFamily: () => ({ added: 1 }), memberRequestAddPerson: () => ({}), submitPayment: () => ({ payNo: 'P', amount: 75, items: ['REG'] }), submitRequest: () => ({ requestNo: 'C' }), memberChangeCode: () => ({ token: A }), memberSetId: () => ({ last4: '0000' }), memberBankLetter: () => ({}), acceptPopia: () => ({}), memberChoose: () => ({ choice: { state: 'stay' } }),
    memberRequests: (bp) => ({ requests: [{ no: `C of ${bp}` }] }), memberBoost: (bp) => ({ asks: [], mine: [{ no: bp }], beads: [bp], families: [{ no: bp }] }) };
  const state = {
    WHOSE: '', ME: null, ACCT: null, HOME_RUN: null, PRE: null, CLOSED: null, MELOAD: null, MYREQ: null, SOC: { boost: {} }, FAM_RUN: 0, PAY_RUN: 0, REQ_SEQ: 0, FAM_ERR: null, HELPED: [], NEXT: 'home', SID: 's', db: 0, OUTBOX: 'o', els, $, asked, box: {},
    member: { token: '', viewing: '', get bp() { return this.token; }, signOut() { this.token = ''; } },
    document: { activeElement: null, body: { classList: { remove() {} } }, querySelector: (q) => (q.startsWith('section.card') ? { id: `v-${state.at}` } : { value: 'eft', focus() {} }), querySelectorAll: () => [{ set textContent(x) { state.line = x; } }] },
    sessionStorage: { getItem: (k) => state.kept[k] || null, removeItem: (k) => { delete state.kept[k]; } }, kept: {}, navigator: { onLine: true },
    localStorage: { getItem: () => state.box.o || null, setItem: (k, v) => { state.box[k] = v; }, removeItem: (k) => { delete state.box[k]; } }, outboxRaw: () => state.box.o || null, savedPays, savedPayDrop, savedPayTrouble, savedHelpLost: () => null, outboxBusy: false, savedPayAdd, clock: 1e6, Date: { now: () => state.clock },
    // The pages: which one is open, the line that says why, the form's own error line, and the screen after a send.
    at: 'home', line: '', failed: '', received: null, show(v) { state.at = v; }, needMember: async (v) => { state.NEXT = v; state.at = 'signin'; }, fail(id, e) { state.failed = `${id}: ${e.message}`; }, fieldError(_, m) { if (m) state.failed = m; }, done(...x) { state.received = x; },
    t: (x, v = {}) => x.replace(/\{(\w+)\}/g, (_, k) => v[k]), MEMBER_ONLY: ['family', 'pay', 'report', 'history', 'me'], run: (fn, d) => state.call(fn, d), readFile: async () => 'file', rid: () => `r${state.rids += 1}`, rids: 0, SENDING: false, SENT: {}, busyN: 0, busy(on) { state.busyN += on ? 1 : -1; }, pickTrouble: () => '', nameCase: String, num: String,
    // What each form holds.
    PICK: { rep: 'certificate', pay: 'slip' }, clearPick: (k) => { delete state.PICK[k]; }, REP_FOR: '', NC_FOR: '', HELD: '', SAME_SAID: null, repWho: () => ({ value: 'f1', dataset: { name: 'Example' } }), dodValue: () => '2026-12-30',
    payAmount: () => 75, payPlanItems: () => ['REG'], payKindAsked: async () => false, potAdd: () => 0, helpGive: () => 0, paySameAsked: () => false, boostTicked: () => [], grieving: async () => false, failKind: () => 'offline', FAIL_WORDS: { offline: ['', 'No signal right now'] },
    listsLocked: () => false, needRules: false, rulesShown: () => '', tok: 0,
    readAcct: (bp) => ask('account', bp, pays(bp)), call: (fn, d) => ask(fn, state.member.bp, server[fn](state.member.bp), d), doc: (_, path) => path.split('/').pop(), getDoc: (bp) => ask('record', bp, { data: () => ({ bp, name: `Name ${bp}` }) }),
    loadSociety: async () => {}, joinedInTime: () => true, outReason: () => '', meTrouble, mask: String, endedLine: (x) => { state.ended = x; }, historyList: () => state.ACCT.payments, newestPayment: (list) => list[0], payRow: (p) => p.no, esc: String,
    // The first member's answer comes at last, or the read fails.
    async answer(what, bp, bad) { const i = asked.findIndex((x) => x.what === what && x.bp === bp); assert.ok(i >= 0, `${what} was not asked for ${bp}`); const x = asked.splice(i, 1)[0]; if (bad) x.bad(bad); else x.ok(); for (let k = 0; k < 4; k++) await wait(); },
    async signIn(bp) { state.member.token = bp; state.ME = null; const run = state.meState(); await wait(); await state.answer('record', bp); return run; }, // as b-signin does: ME = null; needMember
  };
  const none = () => {}, env = new Proxy(state, { has: (_, k) => typeof k === 'string' && !(k in globalThis && !(k in state)), get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : none) });
  new Function('env', `with (env) { ${PAGE.map(cut).join('\n')}\n${PAGE.map((n) => `this.${n} = ${n};`).join('')}\n${TAPS.map((id) => tap(`$('${id}').onclick = sends(async () => {`, '\n});')).join('\n')} }`).call(state, env);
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

test('everything read for a member goes when the sign-in ends or another member signs in; a refresh of their own record keeps it', async () => {
  const src = cut('forgetMember') + cut('forgetForms'), empty = (v) => !v || (typeof v === 'function') || (Array.isArray(v) ? !v.length : typeof v === 'object' && Object.values(v).every((x) => !x || (Array.isArray(x) && !x.length)));
  for (const name of THEIRS) assert.match(src, new RegExp(`\\b${name}\\b`), name);
  const fill = (p) => { for (const n of THEIRS) if (!['WHOSE', 'ME', 'MELOAD'].includes(n)) p[n] = ['theirs']; p.$('acct').innerHTML = p.$('homeref').innerHTML = 'theirs'; p.$('fr-n').value = 'theirs'; };
  const left = (p) => THEIRS.filter((n) => !['WHOSE', 'ME', 'PRE'].includes(n) && !empty(p[n])).concat(['acct', 'homeref'].filter((id) => p.$(id).innerHTML), p.$('fr-n').value ? 'fr-n' : []);
  let p = phone(); await p.signIn(A); fill(p); p.dropSignIn(); assert.deepStrictEqual(left(p), [], 'signed out'); assert.strictEqual(p.WHOSE, '');
  p = phone(); await p.signIn(A); fill(p); p.member.token = ''; assert.strictEqual(await p.meState(), 'none'); assert.deepStrictEqual(left(p), ['SHARED', 'SAME_SAID', 'fr-n'], 'ended by itself: only what they were filling in');
  p.member.token = B; p.checkMember(); assert.deepStrictEqual(left(p), [], 'until another member signs in');
  p = phone(); await p.signIn(A); fill(p); await p.signIn(B); assert.deepStrictEqual(left(p), [], 'another member');
  p = phone(); await p.signIn(A); fill(p); p.REP_WANT = 'C-9001'; await p.signIn(A); assert.strictEqual(p.REP_WANT, 'C-9001', 'the same member: kept');
  // A slip shared into the app before anyone was signed in waits for the sign-in.
  p = phone(); p.SHARED = 'slip'; p.dropSignIn(); await p.signIn(A); assert.strictEqual(p.SHARED, 'slip');
  // A super admin viewing: the page says the viewing has ended, as before.
  p = phone(); await p.signIn(A); p.member.viewing = A; p.member.token = ''; p.checkMember(); assert.strictEqual(p.WHOSE, A);
});

/** What each tap sends, and the page it is on. */
const SENDS = { 'b-report': ['submitRequest', 'report'], 'b-pay': ['submitPayment', 'pay'], 'b-fam': ['memberSaveFamily', 'family'], 'b-fr': ['memberRequestAddPerson', 'family'], 'b-me-code': ['memberChangeCode', 'me'], 'b-me-id': ['memberSetId', 'me'], 'b-popia': ['acceptPopia', 'popia'] };
/** Signed in as A on that page, with every box filled in, the tap not made yet. */
async function form(id) {
  const p = phone(); await p.signIn(A); p.at = SENDS[id][1]; p.REP_FOR = A; for (const x of ['me-oldcode', 'me-newcode', 'me-newcode2', 'pay-date']) p.$(x).value = '123456';
  p.tap = async () => { const run = p.$(id).onclick(); for (let k = 0; k < 4; k++) await wait(); return run; }; p.sent = () => p.asked.filter((x) => x.what === SENDS[id][0]).length;
  return p;
}
const ENDED = 'It was not sent. Your sign-in on this phone has ended. Please sign in again.', OTHER = 'It was not sent. Another member is signed in on this phone now. Please sign out and sign in as yourself.';

test('a saved payment refused behind an open form: the page is left with the reason; a tap with no member says so and opens the sign-in', async () => {
  const p = await form('b-report'); p.box.o = JSON.stringify([{ bp: A, data: { rid: 'x' } }]);
  const run = p.outboxSend(); await wait(); p.member.token = ''; await p.answer('submitPayment', A, Object.assign(new Error('no'), { code: 'unauthenticated' })); await run;
  assert.deepStrictEqual([p.at, p.line, p.ME], ['home', 'Your sign-in on this phone has ended. Please sign in again.', null]);
  for (const id of Object.keys(SENDS)) {
    const q = await form(id); q.forgetMember(true); q.member.token = ''; q.line = ''; await q.tap(); // however it came to be: no member behind an open form
    assert.deepStrictEqual([q.at, q.line, q.sent()], ['signin', ENDED, 0], id); if (id !== 'b-popia') assert.strictEqual(q.NEXT, SENDS[id][1], 'and back to it');
    const r = await form(id); r.member.token = ''; r.failed = ''; const go = r.tap(); // ended by itself, the page not told yet
    if (id === 'b-pay') { await wait(); await wait(); await wait(); await r.answer('submitPayment', '', Object.assign(new Error('no'), { code: 'unauthenticated' })); } // tried: without signal it is kept on the phone
    await go; assert.deepStrictEqual([r.at, r.line], ['signin', ENDED], id);
  }
});

test('their own record missing for a moment: read again, then sent; not readable: the form says so', async () => {
  const p = await form('b-report'); p.ME = null; const go = p.tap(); await wait(); await p.answer('record', A); await wait(); assert.strictEqual(p.sent(), 1); await p.answer('submitRequest', A); await go; assert.strictEqual(p.received[1], 'Request C received');
  const h = await form('b-report'); h.member.token = ''; h.forgetMember(true); h.member.token = A; const held = h.tap(); await wait(); await h.answer('record', A); await wait(); assert.strictEqual(h.sent(), 1, 'ended, and signed in again in another window'); await h.answer('submitRequest', A); await held;
  const q = await form('b-report'); q.ME = null; const bad = q.tap(); await wait(); await q.answer('record', A, Object.assign(new Error('No signal.'), { network: true })); await bad;
  assert.deepStrictEqual([q.failed, q.sent()], ['e-report: No signal.', 0]);
});

test('another member signed in from another window: nothing is sent as them, and it is said', async () => {
  for (const id of Object.keys(SENDS)) {
    const p = await form(id); p.member.token = B; await p.tap();
    assert.deepStrictEqual([p.sent(), p.at, p.line, p.PICK.rep], [0, 'home', OTHER, undefined], id);
    if (!['b-report', 'b-pay'].includes(id)) continue;
    const q = await form(id); q.readFile = async () => { q.member.token = B; return 'file'; }; await q.tap(); assert.deepStrictEqual([q.sent(), q.line], [0, OTHER], `${id}, while the file was read`);
  }
  const p = await form('b-me-id'); p.member.token = B; await p.choosePick({}); assert.strictEqual(p.line, OTHER);
  assert.strictEqual(p.stillFor(A), false);
  const v = await form('b-me-id'); v.member.token = B; v.member.viewing = A; assert.ok(v.stillFor(A), 'a super admin viewing'); v.member.viewing = ''; Object.defineProperty(v.member, 'bp', { get: () => '' }); assert.ok(v.stillFor(A), 'a token that does not say whose it is: the server decides');
});

test('sent, and the page changed before the answer: that it was sent is said, never what; a normal send says it on the page', async () => {
  for (const id of ['b-report', 'b-pay', 'b-fam', 'b-fr', 'b-me-id']) {
    const p = await form(id), go = p.tap(); await wait(); await wait(); await wait(); assert.strictEqual(p.sent(), 1, id);
    p.member.token = B; p.leaveMember(); assert.strictEqual(p.at, 'home'); await p.answer(SENDS[id][0], A); await go;
    assert.deepStrictEqual([p.line, p.received], ['It was sent. Please sign in again to see it.', null], id);
  }
  const lost = await form('b-report'), go = lost.tap(); await wait(); await wait(); await wait(); lost.member.token = ''; lost.leaveMember(); await lost.answer('submitRequest', A, Object.assign(new Error('x'), { network: true })); await go;
  assert.deepStrictEqual([lost.line, lost.PICK.rep], ['We do not know if it was sent. Please sign in again to check.', 'certificate']);
  for (const [id, said] of [['b-report', 'We are sorry for your loss.'], ['b-pay', 'Payment received']]) { const p = await form(id), run = p.tap(); await wait(); await wait(); await wait(); await p.answer(SENDS[id][0], A); await run; assert.strictEqual(p.received[0], said); assert.strictEqual(p.line, ''); }
});

test('the sign-in ended by itself: a half-filled report, request and family list wait for the same member; signing out, or another member, clears them', async () => {
  const half = async () => { const p = await form('b-report'); p.PICK.bank = 'letter'; p.NC_FOR = 'f1'; p.$('fr-n').value = 'Example'; p.kept[`bp-fam-draft-${A}`] = '[]'; return p; };
  const has = (p) => [p.PICK.rep, p.PICK.bank, p.REP_FOR, p.NC_FOR, p.$('fr-n').value, p.kept[`bp-fam-draft-${A}`]], all = ['certificate', 'letter', A, 'f1', 'Example', '[]'], none = [undefined, undefined, '', '', '', undefined];
  const ends = { looked: (p) => { p.member.token = ''; p.leaveMember(); }, asked: async (p) => { p.member.token = ''; await p.meState(); }, tapped: async (p) => { p.member.token = ''; await p.tap(); }, refused: (p) => p.dropSignIn(true) };
  for (const [how, end] of Object.entries(ends)) {
    let p = await half(); await end(p); assert.strictEqual(p.ME, null, how); assert.deepStrictEqual(has(p), all, how); await p.signIn(A); assert.deepStrictEqual(has(p), all, `${how}, the same member again`); assert.strictEqual(p.HELD, '');
    p = await half(); await end(p); p.member.token = B; p.checkMember(); assert.deepStrictEqual(has(p), none, `${how}, another member: at once, before anything is read`);
  }
  let p = await half(); p.dropSignIn(); assert.deepStrictEqual(has(p), none, 'Sign out');
  p = await half(); await p.signIn(B); assert.deepStrictEqual(has(p), none, 'another member, with no sign-out between');
  assert.match(app, /if \(member\.viewing\) return stopViewing\(\);\n\s+dropSignIn\(\);/, 'the Sign out button clears');
});

test('money: a payment is kept for the member who paid it, every tap that sends goes through sender, and no old answer signs anybody in', async () => {
  const p = phone(); await p.signIn(B); assert.ok(p.outboxSave({ rid: 'r' }, 0, A)); assert.strictEqual(JSON.parse(p.box.o)[0].bp, A);
  // Without signal: kept on the phone, also when the sign-in has ended; for the one who paid, also when the page is not theirs any more.
  for (const [now, line] of [[A, ''], ['', ''], [B, 'A payment is saved on this phone. Sign in to send it.']]) {
    const q = await form('b-pay'); if (now === '') q.member.token = ''; const go = q.tap(); await wait(); await wait(); await wait(); if (now === B) { q.member.token = B; q.leaveMember(); }
    await q.answer('submitPayment', now === '' ? '' : A, Object.assign(new Error('x'), { network: true })); await go; assert.deepStrictEqual([JSON.parse(q.box.o)[0].bp, q.line, q.received ? q.received[4] : ''], [A, line, now === B ? '' : 'kept']);
  }
  const code = await form('b-me-code'), go = code.tap(); await wait(); code.member.token = ''; code.leaveMember(); await code.answer('memberChangeCode', A); await go; assert.strictEqual(code.member.token, ''); assert.match(code.line, /^Your secret code was changed\./);
  assert.match(tap("$('ownq-yes').onclick", '\n  };'), /OWNQ\.who !== w\) return;[^\n]*\n\s+member\.set\(/);
  // Every call that saves something for the member: sender comes before it.
  const src = app.replace(/^\s*\/\/.*$/gm, ''), calls = [...src.matchAll(/await run\('(\w+)'/g)].filter((m) => !['memberSignIn', 'memberLinkSignIn', 'requestNewCode', 'joinSociety', 'requestStatus', 'findMyNumber', 'buddyPay', 'payLinkPay'].includes(m[1]));
  assert.strictEqual(calls.length, 12); for (const m of calls) assert.match(src.slice(Math.max(0, m.index - 4200), m.index).split(/onclick = async|async function |(?=sends\(async)/).pop(), /^sends\(async [\s\S]*bp = await sender\(say(?:, true)?\); if \(!bp\) return;/, m[1]);
  assert.match(app, /st\.v === 'done' && DONE_FOR !== WHOSE \? 'home'/, 'Back never opens "Payment received" of the member before');
});

test('2.125.3: two quick taps send once, and the button comes back after an answer, an error or a stop', async () => {
  for (const id of Object.keys(SENDS)) {
    const p = await form(id), one = p.$(id).onclick(), two = p.$(id).onclick(); assert.strictEqual(p.busyN, 1, `${id}: busy from the tap`); await two; // ends at once
    for (let k = 0; k < 4; k++) await wait();
    await p.$(id).onclick(); assert.deepStrictEqual([p.sent(), p.busyN], [1, 1], `${id}: once, and still busy`);
    await p.answer(SENDS[id][0], A, Object.assign(new Error('Not now.'), { code: 'failed-precondition' })); await one; assert.strictEqual(p.busyN, 0, `${id}: free again after an error`); assert.match(p.failed, /Not now/);
    const again = p.tap(); await wait(); await wait(); await wait(); assert.strictEqual(p.sent(), 1, `${id}: it can be sent again`); p.asked.length = 0;
    const q = await form(id); q.member.token = B; await q.tap(); assert.deepStrictEqual([q.busyN, q.SENDING], [0, false], `${id}: and after a stop`); void again;
  }
  const c = await form('b-me-id'), go = c.choosePick({}); await c.choosePick({}); await wait(); assert.strictEqual(c.asked.filter((x) => x.what === 'memberChoose').length, 1); await c.answer('memberChoose', A); await go; assert.strictEqual(c.busyN, 0);
  // While the photo is read, and when it cannot be.
  let gone; const r = await form('b-report'); r.readFile = () => new Promise((_, bad) => { gone = bad; }); const run = r.tap(); await wait(); await r.$('b-report').onclick(); assert.strictEqual(r.busyN, 1); gone(new Error('No photo.')); await run; assert.deepStrictEqual([r.failed, r.busyN, r.sent()], ['e-report: No photo.', 0, 0]);
});

test('2.125.3: the same form sent again unchanged keeps its number; a changed one, or one after an answer, gets a new one', async () => {
  const lost = () => Object.assign(new Error('x'), { network: true }), file = (name) => ({ name, size: 5, lastModified: 1 });
  for (const [id, pick] of [['b-report', 'rep'], ['b-pay', 'pay']]) {
    const what = SENDS[id][0], p = await form(id); p.PICK[pick] = file('a.jpg'); p.localStorage = { getItem: () => null, setItem() { throw new Error('full'); } }; // the phone cannot keep a payment
    const send = async (bad) => { const run = p.tap(); await wait(); await wait(); await wait(); const no = p.asked.find((x) => x.what === what).data.rid; await p.answer(what, A, bad); await run; return no; };
    const first = await send(lost()); assert.ok(first); assert.strictEqual(await send(lost()), first, `${id}: unchanged`);
    p.PICK[pick] = file('b.jpg'); const other = await send(lost()); assert.notStrictEqual(other, first, 'another photo');
    if (id === 'b-report') { p.member.token = ''; p.leaveMember(); await p.signIn(A); p.at = 'report'; } // not known if it was sent, and signed in again
    assert.strictEqual(await send(), other); if (!p.ME) await p.answer('record', A);
    p.PICK[pick] = file('b.jpg'); assert.notStrictEqual(await send(lost()), other, 'answered: the next one is new');
    p.forgetForms(A); assert.deepStrictEqual(p.SENT, {}, 'nothing of it stays for somebody else');
  }
  const p = await form('b-me-id'), on = {}; p.wireLetters({ addEventListener: (k, fn) => { on[k] = fn; } }, async () => {});
  const letter = async (bad) => { const run = on.change({ target: { closest: () => ({ dataset: { rqfile: 'C-9001', rqat: '' }, files: [file('l.jpg')] }) } }); for (let k = 0; k < 4; k++) await wait(); const no = p.asked.find((x) => x.what === 'memberBankLetter').data.rid; await p.answer('memberBankLetter', A, bad); await run; return no; };
  const no = await letter(lost()); assert.strictEqual(await letter(), no); assert.notStrictEqual(await letter(), no);
  // The server gives the first answer to a repeated number for these three, and only these.
  const server = readFileSync(new URL('../../supabase/functions/api/lib/member.js', import.meta.url), 'utf8');
  for (const fn of ['submitPayment', 'submitRequest', 'memberBankLetter']) assert.match(server, new RegExp(`export const ${fn} = onCall\\(async \\(req\\) => \\{[^}]*\\};?[^}]*return once\\(sid, d\\.rid,|export const ${fn} = onCall\\(async \\(req\\) => \\{[\\s\\S]{0,120}return once\\(sid, d\\.rid,`), fn);
});

test('2.125.3: a payment kept on the phone while the page was left is not offered again', async () => {
  const p = await form('b-pay'); p.SHARED = 'slip'; const go = p.tap(); await wait(); await wait(); await wait(); p.member.token = ''; p.leaveMember(); assert.strictEqual(p.PICK.pay, 'slip');
  await p.answer('submitPayment', A, Object.assign(new Error('x'), { network: true })); await go;
  assert.deepStrictEqual([p.line, JSON.parse(p.box.o)[0].bp, p.PICK.pay, p.SHARED], ['A payment is saved on this phone. Sign in to send it.', A, undefined, null]);
});

test('2.125.3: a photo that cannot be read ends with words', async () => {
  for (const how of ['gone', 'no memory']) {
    const Reader = class { readAsDataURL() { setTimeout(() => (how === 'gone' ? this.onerror() : (this.result = 'data:image/jpeg;base64,AA', this.onload())), 0); } }, Img = class { set src(_) { setTimeout(() => this.onload(), 0); } };
    const read = new Function('PICK', 'FileReader', 'Image', 'shrinks', 'dHash', 'shrunkSize', 'document', `${cut('readFile')}\nreturn readFile;`)({ rep: { type: 'image/jpeg', size: 9 } }, Reader, Img, () => true, () => '', () => ({ w: 1, h: 1 }), { createElement: () => ({ getContext: () => null }) });
    await assert.rejects(Promise.race([read('rep'), new Promise((ok) => setTimeout(ok, 200))]), /could not read that (?:photo|file)/, how);
  }
});

test('2.125.3: the number is kept for 10 minutes from the first time only, or while the payment waits on the phone; once that is sent, a new one', async () => {
  const lost = () => Object.assign(new Error('x'), { network: true }), file = () => ({ name: 'a.jpg', size: 5, lastModified: 1 }), MIN = 60e3;
  const sender = (p, run, what) => async (min, bad) => { p.clock = 1e6 + min * MIN; const go = run(); for (let k = 0; k < 6; k++) await wait(); const no = p.asked.find((x) => x.what === what).data.rid; await p.answer(what, A, bad); await go; return no; };
  const r = await form('b-report'); r.PICK.rep = file(); const rep = sender(r, () => r.tap(), 'submitRequest');
  const q = await form('b-me-id'), on = {}; q.wireLetters({ addEventListener: (k, fn) => { on[k] = fn; } }, async () => {});
  const letter = sender(q, () => on.change({ target: { closest: () => ({ dataset: { rqfile: 'C-9001', rqat: '' }, files: [file()] }) } }), 'memberBankLetter');
  const f = await form('b-pay'); f.PICK.pay = file(); f.localStorage.setItem = () => { throw new Error('full'); }; // not kept on the phone
  for (const [name, send] of [['report', rep], ['letter', letter], ['payment', sender(f, () => f.tap(), 'submitPayment')]]) {
    const first = await send(0, lost()); assert.strictEqual(await send(6, lost()), first, `${name}: a lost answer`); assert.strictEqual(await send(9.9, lost()), first);
    const later = await send(10.1, lost()); assert.notStrictEqual(later, first, `${name}: 10 minutes from the first, not from the last try`); assert.strictEqual(await send(20, lost()), later);
  }
  // Kept without signal: one payment on the phone however often and however late it is sent again.
  const p = await form('b-pay'), pay = sender(p, () => p.tap(), 'submitPayment'), kept = () => savedPays(p.box.o).map((x) => x.data.rid), again = () => { p.PICK.pay = file(); };
  again(); const no = await pay(0, lost()); again(); assert.strictEqual(await pay(50, lost()), no, 'it still waits on the phone'); assert.deepStrictEqual(kept(), [no]);
  const box = p.outboxSend(); for (let k = 0; k < 4; k++) await wait(); await p.answer('submitPayment', A); await box; assert.deepStrictEqual(kept(), []);
  again(); const next = await pay(51, lost()); assert.notStrictEqual(next, no, 'sent from the phone: the same form is a new payment'); assert.deepStrictEqual(kept(), [next]);
  again(); assert.strictEqual(await pay(52), next, 'answered on Pay itself'); assert.deepStrictEqual(kept(), [], 'nothing is left to send'); again(); assert.notStrictEqual(await pay(53), next);
});

test('2.126.1: a payment kept on the phone is sent while Pay is open: the same form there is emptied, another one never, and one being sent keeps its number', async () => {
  const lost = () => Object.assign(new Error('no'), { network: true }), slip = (name = 's.jpg') => ({ name, size: 10, lastModified: 5 }), count = (p) => p.asked.filter((x) => x.what === 'submitPayment').length;
  /** A payment of A kept without signal, with Pay open again and its slip chosen again; then what is changed, and the phone sends it. */
  const again = async (change = () => {}) => {
    const p = phone(); await p.signIn(A); p.at = 'pay'; p.$('pay-date').value = '2026-12-30'; p.PICK.pay = slip(); p.drawn = 0; p.renderPay = () => { p.drawn += 1; };
    const run = p.$('b-pay').onclick(); for (let k = 0; k < 6; k++) await wait(); await p.answer('submitPayment', A, lost()); await run; assert.strictEqual(savedPays(p.box.o).length, 1);
    p.PICK.pay = slip(); change(p); const box = p.outboxSend(); for (let k = 0; k < 4; k++) await wait(); return [p, box];
  };
  let [p, box] = await again(); await p.answer('submitPayment', A); await box;
  assert.deepStrictEqual([p.PICK.pay, p.drawn, savedPays(p.box.o).length], [undefined, 1, 0], 'the same payment: a tap on Send has nothing to send');
  // Another slip, amount, day or way of paying, no slip yet, or another page: what they fill in stays.
  for (const [name, change] of Object.entries({ slip: (x) => { x.PICK.pay = slip('other.jpg'); }, amount: (x) => { x.payAmount = () => 150; }, day: (x) => { x.$('pay-date').value = '2026-12-31'; }, how: (x) => { x.document.querySelector = (q) => (q.startsWith('section.card') ? { id: `v-${x.at}` } : { value: 'Cash deposit' }); }, page: (x) => { x.at = 'help'; } })) {
    [p, box] = await again(change); const had = p.PICK.pay; await p.answer('submitPayment', A); await box; assert.deepStrictEqual([p.PICK.pay === had && !!had, p.drawn], [true, 0], name);
  }
  // The answer to "Is this the same payment?" is asked at Send: not given yet, it is still the same payment.
  [p, box] = await again((x) => { const [what, files] = JSON.parse(x.SENT.pay.key); what[1].notSame = ['P-1']; x.SENT.pay.key = JSON.stringify([what, files]); }); await p.answer('submitPayment', A); await box; assert.strictEqual(p.drawn, 1);
  // Send was tapped while the phone was sending it: the same number, so the server gives its first answer and there is one payment.
  [p, box] = await again(); let free = null; p.readFile = () => new Promise((ok) => { free = () => ok('file'); }); const rid = p.SENT.pay.rid, run = p.$('b-pay').onclick(); for (let k = 0; k < 6; k++) await wait();
  await p.answer('submitPayment', A); await box; assert.ok(p.PICK.pay, 'not emptied under it'); free(); for (let k = 0; k < 6; k++) await wait(); assert.strictEqual(count(p), 1); assert.strictEqual(p.asked.find((x) => x.what === 'submitPayment').data.rid, rid);
  await p.answer('submitPayment', A); await run; assert.strictEqual(p.SENT.pay, undefined, 'answered: the next one is a new payment');
  // The same when it was kept more than 10 minutes ago: no longer waiting on the phone, its old time alone would give a new number.
  [p, box] = await again((x) => { x.SENT.pay.at -= 11 * 60000; }); let go = null; p.readFile = () => new Promise((ok) => { go = () => ok('file'); }); const old = p.SENT.pay.rid, tap = p.$('b-pay').onclick(); for (let k = 0; k < 6; k++) await wait();
  await p.answer('submitPayment', A); await box; go(); for (let k = 0; k < 6; k++) await wait(); assert.strictEqual(p.asked.find((x) => x.what === 'submitPayment').data.rid, old, 'kept long ago: still the same number');
  await p.answer('submitPayment', A); await tap;
});
