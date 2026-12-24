// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Helpers for tests against the local Supabase stack (`supabase start`). Made-up data only.
import { execSync } from 'node:child_process';
import { hashCode } from '../../supabase/functions/api/lib/codes.js';

const status = (() => {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY && process.env.SUPABASE_ANON_KEY) {
    return { API_URL: process.env.SUPABASE_URL, SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_KEY, ANON_KEY: process.env.SUPABASE_ANON_KEY };
  }
  return JSON.parse(execSync('supabase status -o json', { cwd: new URL('../..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'ignore'] }).toString());
})();
export const URL_ = status.API_URL;
export const API = `${status.API_URL}/functions/v1/api`;
const SERVICE = status.SERVICE_ROLE_KEY, ANON = status.ANON_KEY;
export const ANON_KEY = ANON; // 2.81.0: for a raw call whose reply headers a test reads (paylink.test.mjs)

/** A fresh society id per test file, so files never see each other's data. */
export const newSid = (name) => `t-${name}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function rpc(fn, body) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${t}`);
  return t ? JSON.parse(t) : null;
}

/** 2.68.0: one database call with the server key, as the api makes it: { status, text } (the paged reads test). */
export async function rpcRaw(fn, body) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, text: await r.text() };
}

const enc = (v) => (v instanceof Date ? { $date: v.toISOString() } : Array.isArray(v) ? v.map(enc)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v);

/** Write documents directly (as the old "rules disabled" test setup did). docs: { path: data } */
export async function seed(docs, merge = false) {
  const writes = Object.entries(docs).map(([path, data]) => ({ op: merge ? 'merge' : 'set', path, data: enc(data) }));
  const r = await rpc('doc_commit', { reads: [], writes });
  if (!r.ok) throw new Error('seed failed ' + JSON.stringify(r));
}
/** 2.31.0: one doc_commit straight to the database, with the server key (the append-only test). Throws the database's error. */
export async function commitRaw(writes) {
  return rpc('doc_commit', { reads: [], writes: writes.map((w) => (w.data === undefined ? w : { ...w, data: enc(w.data) })) });
}
/** 2.31.0: a REST request on public.docs with the server key (the append-only test): { ok, status, text }. */
export async function docsRest(method, query, body) {
  const r = await fetch(`${URL_}/rest/v1/docs?${query}`, { method, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { ok: r.ok, status: r.status, text: await r.text() };
}
export async function readDoc(path) {
  const [row] = await rpc('doc_get', { paths: [path] });
  return row.data;
}
/** 2.65.0: the version of each document (how many times it was written; 0 when it does not exist), straight from the database. */
export async function versionsOf(paths) {
  const rows = await rpc('doc_get', { paths });
  return Object.fromEntries(rows.map((r) => [r.path, Number(r.version)]));
}
/** 2.30.0: every document of one collection (up to 5,000), data only, straight from the database (for checking what was saved). */
export async function listDocs(parent, filters = []) {
  const rows = await rpc('doc_query', { parent_path: parent, filters: filters.map(([f, op, v]) => ({ f, op, v })), order_field: null, order_desc: false, max_rows: 5000, grp: false, count_only: false });
  return (rows || []).map((r) => r.data);
}

let pepper;
export async function codeHash(sid, bp, code) {
  if (!pepper) pepper = await rpc('server_secret', { secret_name: 'code_pepper' });
  return hashCode(pepper, sid, bp, code);
}

/** 2.29.0: the key the database's midnight job sends with dailyCheck (x-cron-key); without it the api refuses the check. */
export const cronKey = () => rpc('server_secret', { secret_name: 'cron_key' });

/** Call the api as nobody, a member (token), an admin (person from adminUser) or Claude (the robot, with a key). */
export function client() {
  const who = { member: null, admin: null, adminPin: null, robot: null };
  // extra (2.64.0): more headers for one call (the slow-call test's x-test-slow-ms); ctx: what a page sends about itself.
  const call = async (fn, data = {}, extra = {}, ctx = null) => {
    const headers = { 'Content-Type': 'application/json', apikey: ANON, ...extra };
    if (who.member) headers['x-member-token'] = who.member;
    if (who.adminPin) headers['x-admin-token'] = who.adminPin;
    if (who.admin) headers.Authorization = `Bearer ${who.admin}`;
    if (who.robot !== null) headers['x-robot-key'] = who.robot;
    const r = await fetch(API, { method: 'POST', headers, body: JSON.stringify({ fn, data, ...(ctx ? { ctx } : {}) }) });
    const b = await r.json();
    if (b.error) { const e = new Error(b.error.message); e.code = b.error.code; e.rid = b.error.rid; throw e; }
    return b.result;
  };
  return {
    call,
    read: (q) => call('read', q),
    asMember(token) { who.member = token; who.admin = null; },
    asAdmin(jwt) { who.admin = jwt; who.member = null; who.adminPin = null; },
    asAdminPin(token) { who.adminPin = token; who.admin = null; who.member = null; },
    asRobot(key) { who.robot = key; who.admin = null; who.member = null; who.adminPin = null; },
    signOut() { who.member = null; who.admin = null; who.adminPin = null; who.robot = null; },
  };
}

/** Create (or reuse) a confirmed email sign-in for a test admin and return its access token. */
export async function adminToken(email) {
  const password = 'Test-only-password-1';
  await fetch(`${URL_}/auth/v1/admin/users`, {
    method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true }),
  }).then((r) => r.text());
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  });
  const b = await r.json();
  if (!b.access_token) throw new Error('admin sign-in failed: ' + JSON.stringify(b));
  return b.access_token;
}

export const errOf = (p) => p.then(() => { throw new Error('expected an error'); }, (e) => e.message);
export const PDF = Buffer.from('%PDF-1.4 test').toString('base64');
let fresh = 0;
/** A different small PDF each call: one member sending the same file twice is refused (the slip was already sent). */
export const freshPdf = () => ({ type: 'application/pdf', data: Buffer.from(`%PDF-1.4 test ${++fresh} ${Date.now()}`).toString('base64') });

/**
 * Remove every document of one society (browser walk-throughs reuse the real society id locally). 2.31.0: money ledger entries and
 * activity log lines can never be deleted (the database refuses, append-only), so they are left: to start completely clean
 * locally, reset the local database (supabase db reset).
 */
export async function wipe(sid) {
  const r = await fetch(`${URL_}/rest/v1/docs?path=like.${encodeURIComponent(`societies/${sid}`)}*&coll=not.in.(ledger,log)`, { method: 'DELETE', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } });
  if (!r.ok) throw new Error('wipe failed ' + r.status + ' ' + await r.text());
}

/**
 * One admin, one decision (2.6.0): a payment that may be the same money as an earlier one waits until an admin decides on the
 * Doubles page. Here the admin decides "both are real" for every pair holding this payment back, as after checking the bank
 * (with the bank line where it is needed), so a test can then confirm it.
 */
export async function bothReal(admin, sid, no, line = '02/12/2026 TEST BANK LINE 75.00') {
  const r = await admin.call('adminDoubles', { sid });
  const pairs = r.open.filter((x) => (x.stops || []).includes(no));
  if (!pairs.length) throw new Error(`nothing on the Doubles page holds ${no}`);
  for (const x of pairs) await admin.call('adminDoubleKeep', { sid, a: x.a.no, b: x.b.no, note: 'Both are on the bank statement', ...(x.line ? { line } : {}) });
}

/**
 * 2.31.0: a risky fix (undoing a confirmed payment, a paid date, marking a member as left, ...) is asked by one full admin and made
 * when a different full admin approves it (fixes.js). Asks with asker, checks nothing changed yet is the caller's job, approves
 * with approver, and returns what the fix answered.
 */
export async function approved(asker, approver, fn, data) {
  const asked = await asker.call(fn, data);
  if (!asked || !asked.waiting || !/^F-\d{4}$/.test(String(asked.no))) throw new Error(`${fn} did not ask a second admin: ${JSON.stringify(asked)}`);
  return (await approver.call('adminFixDecide', { sid: data.sid, no: asked.no, decision: 'confirmed' })).result;
}

let bankNo = 8000;
/**
 * 2.31.0: the final payout is capped at the money a bank statement shows arrived (banked.js). Members seeded as paid have no
 * payment behind them, so for each bp this adds a made-up confirmed payment for the contribution, with its ledger entry (the ledger
 * check holds), and bank statement lines (5 payments a line) that link them and the payments in nos (already in the test).
 * Returns the payment numbers linked.
 */
export async function bankIt(sid, callId, { bps = [], amount = 0, nos = [] } = {}) {
  const S = `societies/${sid}`, docs = {}, all = [...nos];
  const parts = { reg: 0, contrib: amount, ahead: 0, extra: 0 };
  for (const bp of bps) {
    const no = `P-${++bankNo}`;
    all.push(no);
    docs[`${S}/payments/${no}`] = { no, bp, amount, items: [callId], status: 'confirmed', paidOn: '2026-11-24', method: 'EFT', receivedAt: new Date('2026-11-24T08:00:00Z'),
      decidedBy: 'Test Admin', decidedAt: new Date('2026-11-24T12:00:00Z'), applied: { paid: [callId], credit: 0, roundup: 0, short: {}, parts } };
    docs[`${S}/ledger/pay-${no}`] = { id: `pay-${no}`, dir: 'in', kind: 'payment', amount, cents: true, day: '2026-11-24', ref: no, bp, parts };
  }
  for (let i = 0; i < all.length; i += 5) {
    const key = `L${(Date.now().toString(16) + Math.random().toString(16).slice(2) + '0'.repeat(16)).slice(0, 16)}`;
    docs[`${S}/statementLines/${key}`] = { key, d: '2026-11-24', desc: 'MADE UP BANK LINE', amount: 0, payNos: all.slice(i, i + 5), bp: '', note: '', by: 'Test Admin' };
  }
  await seed(docs);
  return all;
}
