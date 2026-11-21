// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The api: one HTTPS endpoint for both sites.
//   POST /api          { fn, data }   -> { result } or { error: { code, message } }
//   POST /api/migrate  (old app only, signed with its owner's Google identity)
// Members send their session token in "x-member-token"; admins send their sign-in token as
// "Authorization: Bearer ...". Nobody else can do anything except sign in.
import { ApiError, STATUS, env } from './core.js';
import * as member from './member.js';
import * as admin from './admin.js';
import * as signin from './signin.js';
import { read } from './reads.js';
import { migrateImport, backupExport } from './migrate.js';
import * as adminpin from './adminpin.js';
import * as family from './family.js';
import * as messages from './messages.js';

const ACTIONS = {
  memberSignIn: signin.memberSignIn,
  acceptPopia: member.acceptPopia, submitPayment: member.submitPayment, submitRequest: member.submitRequest,
  requestStatus: member.requestStatus, findMyNumber: member.findMyNumber,
  memberRequestAddPerson: admin.memberRequestAddPerson,
  adminActivate: admin.adminActivate, adminAcceptPopia: admin.adminAcceptPopia, adminSetAdmin: admin.adminSetAdmin,
  adminDecidePayment: admin.adminDecidePayment, adminRecordCash: admin.adminRecordCash, adminAddCredit: admin.adminAddCredit, adminFamily: admin.adminFamily,
  adminDecideApproval: admin.adminDecideApproval, adminUpdateRequest: admin.adminUpdateRequest, adminCloseCall: admin.adminCloseCall,
  adminAddMember: admin.adminAddMember, adminMember: admin.adminMember, adminFileLink: admin.adminFileLink,
  adminRebuildRoster: admin.adminRebuildRoster, adminRunHoldCheck: admin.adminRunHoldCheck,
  adminRegExtend: admin.adminRegExtend, adminChangePin: admin.adminChangePin, adminPopiaStats: admin.adminPopiaStats,
  adminNames: adminpin.adminNames, adminPinSignIn: adminpin.adminPinSignIn, adminNewPin: admin.adminNewPin,
  joinSociety: admin.joinSociety, memberSaveFamily: family.memberSaveFamily, adminAllowFamily: family.adminAllowFamily,
  adminSendList: messages.adminSendList, adminSendInvite: messages.adminSendInvite, adminMarkSent: messages.adminMarkSent,
  adminMarkReminded: messages.adminMarkReminded, adminWeekly: messages.adminWeekly, adminSetNotice: messages.adminSetNotice, adminDuplicates: messages.adminDuplicates,
  adminNotDuplicate: messages.adminNotDuplicate,
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-member-token, x-admin-token, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/**
 * Who is calling. Admin tokens are checked with the sign-in service (cached for a minute);
 * only the sign-in methods in env.adminProviders count (Google in production).
 */
const seen = new Map();
async function adminFromToken(jwt) {
  const hit = seen.get(jwt);
  if (hit && hit.until > Date.now()) return hit.token;
  const res = await fetch(`${env.url}/auth/v1/user`, { headers: { apikey: env.publicKey || env.key, Authorization: `Bearer ${jwt}` } });
  let token = null;
  if (res.ok) {
    const u = await res.json();
    const provider = (u.app_metadata && u.app_metadata.provider) || '';
    if (u.email && (u.email_confirmed_at || u.confirmed_at) && env.adminProviders.includes(provider)) {
      token = { email: String(u.email).toLowerCase(), email_verified: true, uid: u.id };
    }
  } else await res.text();
  if (seen.size > 500) seen.clear();
  seen.set(jwt, { token, until: Date.now() + 60e3 });
  return token;
}

async function caller(req) {
  const m = req.headers.get('x-member-token');
  if (m) return signin.verifyMemberToken(m);
  const a = req.headers.get('x-admin-token');
  if (a) return signin.verifyAdminToken(a);
  const bearer = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!bearer || bearer === env.publicKey || bearer.split('.').length !== 3) return null;
  return adminFromToken(bearer);
}

async function recordError(sid, fn, e) {
  try {
    if (!/^[a-z0-9-]{3,40}$/.test(String(sid || ''))) return;
    await env.db.collection(`societies/${sid}/errors`).add({ at: new Date(), fn, message: String(e && e.message || e).slice(0, 500) });
  } catch { /* never let error logging hide the original error */ }
}

export async function handle(req) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: { code: 'invalid-argument', message: 'POST only' } });
  const url = new URL(req.url);
  let body;
  try { body = await req.json(); } catch { return json(400, { error: { code: 'invalid-argument', message: 'Bad request.' } }); }

  if (url.pathname.endsWith('/backup')) {
    const r = await backupExport(req.headers.get('authorization'), body);
    return json(r.status, r.body);
  }
  if (url.pathname.endsWith('/migrate')) {
    const r = await migrateImport(req.headers.get('authorization'), body);
    return json(r.status, r.body);
  }

  const fn = String((body && body.fn) || '');
  const data = (body && body.data) || {};
  if (fn === 'ping') return json(200, { result: 'ok' }); // the 6-hourly keep-alive ping (see the keep_warm migration)
  try {
    const token = await caller(req);
    let result;
    if (fn === 'read') result = await read(token, data);
    else if (ACTIONS[fn]) result = await ACTIONS[fn]({ auth: token ? { uid: token.uid || '', token } : null, data });
    else throw new ApiError('not-found', 'Unknown action.');
    return json(200, { result: result === undefined ? null : result });
  } catch (e) {
    if (e instanceof ApiError) return json(STATUS[e.code] || 400, { error: { code: e.code, message: e.message } });
    console.error(fn, e);
    await recordError(data.sid, fn, e);
    return json(500, { error: { code: 'internal', message: 'Something went wrong. Please try again.' } });
  }
}
