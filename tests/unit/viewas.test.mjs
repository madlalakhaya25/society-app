// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.120.1: a super admin viewing a member's page (read only). The page's own list of calls was shorter than the server's, so the helper
// beads, help to finish, Your requests, the quiet Home and the choices on hold were missing without a word. The two lists must name the
// same calls; the page lets only the reads through, and stops everything else before it reaches the server.
// Made-up BP numbers and tokens only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() }; };
for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(globalThis, k, { value: mem(), configurable: true, writable: true });
globalThis.location = { hostname: 'localhost', search: '', hash: '', pathname: '/', href: 'http://localhost/' };
const web = await import('../../web/member/backend.js?viewas');
const server = await import('../../supabase/functions/api/lib/app.js');
const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');

let sent = [];
globalThis.fetch = async (url, o) => { sent.push(JSON.parse(o.body)); return new Response(JSON.stringify({ result: { ok: true } })); };
const tokenOf = (c) => `e30.${Buffer.from(JSON.stringify(c)).toString('base64url')}.s`;
test.beforeEach(() => {
  sent = []; localStorage.clear(); sessionStorage.clear();
  sessionStorage.setItem('viewAsToken', JSON.stringify(tokenOf({ role: 'member', bp: 'BP-0990', viewAs: 'one@test.local', exp: Date.now() + 6e5 })));
});

test('the page and the server allow the same calls in a view', () => {
  assert.deepStrictEqual(Object.keys(web.VIEW_CALLS).sort(), [...server.VIEW_CALLS].sort());
});

test('the reads reach the server, as the member page asks them', async () => {
  assert.strictEqual(web.member.viewing, 'BP-0990');
  const reads = [['read', { path: 'societies/demo' }], ['memberRequests', {}], ['memberHold', {}], ['memberBoost', { op: 'see' }], ['memberBoost', { op: 'families' }]];
  for (const [fn, data] of reads) await web.call(fn, data);
  assert.deepStrictEqual(sent.map((b) => [b.fn, b.data]), reads);
  // The page asks them in just this way: another shape would be refused in a view without a word.
  for (const [fn, data] of reads.slice(1)) assert.ok(app.includes(`call('${fn}', ${data.op ? `{ op: '${data.op}' }` : '{}'})`), fn);
});

test('whatever changes something stops in the page: giving, using early help, a choice on hold, and every other action', async () => {
  const no = (fn, data) => assert.rejects(web.call(fn, data), (e) => e.message === web.VIEW_ONLY && e.code === 'permission-denied', `${fn} ${JSON.stringify(data)}`);
  await no('memberBoost', { op: 'give', no: 'C-0001' });
  await no('memberBoost', { op: 'unkeep' });
  await no('memberBoost');
  await no('memberHold', { choice: 'stay' });
  for (const choice of ['stay', 'help', 'leave', 'undo']) await no('memberChoose', { choice });
  const others = [...new Set([...app.matchAll(/\b(?:call|run)\('(\w+)'/g)].map((m) => m[1]))].filter((fn) => !server.VIEW_CALLS.has(fn));
  assert.ok(others.includes('submitPayment') && others.includes('memberBankLetter') && others.includes('memberBuddy'));
  for (const fn of others) await no(fn, {});
  assert.deepStrictEqual(sent, [], 'nothing reached the server');
});

test('a member signed in as usual is not held back', async () => {
  sessionStorage.clear();
  web.member.set(tokenOf({ role: 'member', bp: 'BP-0990' }));
  await web.call('memberBoost', { op: 'give', no: 'C-0001' });
  assert.strictEqual(sent.length, 1);
});

test('a view keeps nothing about the member on the admin\'s phone: the "not quiet" note is neither written nor removed', () => {
  const fn = app.slice(app.indexOf('async function findQuiet()'), app.indexOf('/** A request\'s steps with their days'));
  assert.match(fn, /if \(member\.viewing\) return q;[^\n]*\n\s*try \{ if \(q\) localStorage\.removeItem\(QUIET_NO\); else localStorage\.setItem\(QUIET_NO, key\)/);
});
