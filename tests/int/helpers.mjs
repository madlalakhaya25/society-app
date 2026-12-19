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

/** A fresh society id per test file, so files never see each other's data. */
export const newSid = (name) => `t-${name}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function rpc(fn, body) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${t}`);
  return t ? JSON.parse(t) : null;
}

const enc = (v) => (v instanceof Date ? { $date: v.toISOString() } : Array.isArray(v) ? v.map(enc)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v);

/** Write documents directly (as the old "rules disabled" test setup did). docs: { path: data } */
export async function seed(docs, merge = false) {
  const writes = Object.entries(docs).map(([path, data]) => ({ op: merge ? 'merge' : 'set', path, data: enc(data) }));
  const r = await rpc('doc_commit', { reads: [], writes });
  if (!r.ok) throw new Error('seed failed ' + JSON.stringify(r));
}
export async function readDoc(path) {
  const [row] = await rpc('doc_get', { paths: [path] });
  return row.data;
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
  const call = async (fn, data = {}) => {
    const headers = { 'Content-Type': 'application/json', apikey: ANON };
    if (who.member) headers['x-member-token'] = who.member;
    if (who.adminPin) headers['x-admin-token'] = who.adminPin;
    if (who.admin) headers.Authorization = `Bearer ${who.admin}`;
    if (who.robot !== null) headers['x-robot-key'] = who.robot;
    const r = await fetch(API, { method: 'POST', headers, body: JSON.stringify({ fn, data }) });
    const b = await r.json();
    if (b.error) { const e = new Error(b.error.message); e.code = b.error.code; throw e; }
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

/** Remove every document of one society (browser walk-throughs reuse the real society id locally). */
export async function wipe(sid) {
  const r = await fetch(`${URL_}/rest/v1/docs?path=like.${encodeURIComponent(`societies/${sid}`)}*`, { method: 'DELETE', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } });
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
