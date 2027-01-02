// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The api: one HTTPS endpoint for both sites.
//   POST /api          { fn, data }   -> { result } or { error: { code, message } }
//   POST /api/backup, /api/archive  (the owner's backup script only, signed with their Google identity; migrate.js)
//   2.91.8: /api/migrate (the import from the old app, off since 2.29.0) is gone.
// Members send their session token in "x-member-token"; admins send their sign-in token as
// "Authorization: Bearer ...". Claude (the robot, robot.js) sends its key in "x-robot-key".
// Nobody else can do anything except sign in.
import { ApiError, STATUS, env } from './core.js';
import * as member from './member.js';
import * as pledge from './pledge.js';
import * as buddy from './buddy.js';
import * as paylink from './paylink.js';
import * as admin from './admin.js';
import * as signin from './signin.js';
import { read } from './reads.js';
import { backupExport, archiveSlips } from './migrate.js';
import * as adminpin from './adminpin.js';
import * as family from './family.js';
import * as messages from './messages.js';
import { dailyCheck, holdCheck } from './daily.js';
import { StoreError } from './store.js';
import * as usage from './usage.js';
import * as money from './money.js';
import * as payout from './payout.js';
import * as codes from './codes.js';
import { adminRoster } from './adminroster.js';
import { adminTodoExtras } from './todoextras.js';
import * as alerts from './alerts.js';
import * as refunds from './refunds.js';
import * as robot from './robot.js';
import { VIEW_ONLY } from './member.js';
import { VERSION } from './version.js';
import { clientIp } from './throttle.js';
import { adminFixDecide } from './fixes.js';
import { memberRefTip, adminRefTips } from './adminreftip.js';
import { adminMoneyCheck } from './nightcheck.js';
import { adminApprovals, adminApprovalOpen, adminApprovalsDecide, adminClaudeAsk, adminClaudeAsks } from './adminapprovals.js';
import { recordIssue, levelOf, newRid, cleanCtx, SLOW_MS, adminProblems } from './errlog.js';

const ACTIONS = {
  memberSignIn: signin.memberSignIn, memberLinkSignIn: signin.memberLinkSignIn, requestNewCode: signin.requestNewCode, memberChangeCode: signin.memberChangeCode,
  memberHold: pledge.memberHold, memberChoose: pledge.memberChoose, adminPledge: admin.adminPledge, // 2.51.0 (pledge.js)
  adminLeftUndo: admin.adminLeftUndo, // a wrong "Mark as left" undone by two full admins (leftundo.js)
  adminStopCall: admin.adminStopCall, // a wrongly approved request stopped by two full admins before the family is paid (callstop.js)
  adminKin: admin.adminKin, // the next of kin takes over when the main member died (kin.js)
  adminPot: admin.adminPot, // 2.54.0 (pot.js)
  adminBoost: admin.adminBoost, // 2.55.0, help to finish (boost.js)
  memberBoost: admin.memberBoost, // 2.55.0: members see and give (boost.js)
  adminEarly: admin.adminEarly, adminEarlySuggest: admin.adminEarlySuggest, // 2.55.8, early help for Help to finish (early.js)
  adminEarlyMore: admin.adminEarlyMore, // 2.110.0, add the left-over early help (earlymore.js)
  adminMoveHelp: admin.adminMoveHelp, // 2.118.0, move help from one family to another (movehelp.js)
  adminFinalEarly: admin.adminFinalEarly, // 2.120.0, close a request at what was paid in parts (finalearly.js)
  memberBuddy: buddy.memberBuddy, buddyInfo: buddy.buddyInfo, buddyPay: buddy.buddyPay, // 2.52.0 (buddy.js)
  adminPayLink: paylink.adminPayLink, payLinkInfo: paylink.payLinkInfo, payLinkPay: paylink.payLinkPay, // 2.81.0, each member's own pay link (paylink.js)
  acceptPopia: member.acceptPopia, submitPayment: member.submitPayment, submitRequest: member.submitRequest,
  requestStatus: member.requestStatus, memberRequests: member.memberRequests, memberBankLetter: member.memberBankLetter, findMyNumber: member.findMyNumber, memberSetId: member.memberSetId,
  memberRequestAddPerson: admin.memberRequestAddPerson,
  adminActivate: admin.adminActivate, adminAcceptPopia: admin.adminAcceptPopia, adminSetAdmin: admin.adminSetAdmin, adminSetAway: admin.adminSetAway, adminSetDeputy: admin.adminSetDeputy, adminAlerts: alerts.adminAlerts, adminNotSamePerson: alerts.adminNotSamePerson, adminSaveStatement: alerts.adminSaveStatement, adminRefundPrepare: refunds.adminRefundPrepare, adminRefundPaid: refunds.adminRefundPaid, adminSetCertMonths: refunds.adminSetCertMonths, adminConfirmChange: admin.adminConfirmChange, adminStopChange: admin.adminStopChange,
  adminDecidePayment: admin.adminDecidePayment, adminRecordCash: admin.adminRecordCash, adminPaymentProof: admin.adminPaymentProof, adminOwed: admin.adminOwed, adminFixAmount: admin.adminFixAmount, adminWithdrawPayment: admin.adminWithdrawPayment, adminPaymentWhy: admin.adminPaymentWhy, adminLinkSlip: admin.adminLinkSlip, adminLineIsPayment: admin.adminLineIsPayment, adminSaveProofFacts: admin.adminSaveProofFacts, adminSetPayMethod: admin.adminSetPayMethod, adminDeposits: admin.adminDeposits, adminOldDeposits: admin.adminOldDeposits, adminOldDepositLink: admin.adminOldDepositLink, adminDepositAssign: admin.adminDepositAssign, adminInsights: usage.adminInsights, adminAddCredit: admin.adminAddCredit,   adminDoubles: admin.adminDoubles, adminDoubleKeep: admin.adminDoubleKeep, adminUndoPayment: admin.adminUndoPayment, adminUndoClosedPayment: admin.adminUndoClosedPayment, adminReversePreview: admin.adminReversePreview, adminReversePayment: admin.adminReversePayment, adminRecountParts: admin.adminRecountParts, adminDoubleProof: admin.adminDoubleProof, adminCreditDecide: admin.adminCreditDecide, adminFamily: admin.adminFamily,
  adminDecideApproval: admin.adminDecideApproval, adminUpdateRequest: admin.adminUpdateRequest, adminNameHold: admin.adminNameHold, adminReplaceCert: admin.adminReplaceCert, adminCloseCall: admin.adminCloseCall, adminReportDeath: admin.adminReportDeath, adminRecordFromStatement: admin.adminRecordFromStatement, adminChecking: admin.adminChecking,
  adminAddMember: admin.adminAddMember, adminMember: admin.adminMember, adminFileLink: admin.adminFileLink,
  adminRobotQueue: admin.adminRobotQueue, adminRobotSuggest: admin.adminRobotSuggest, adminRobotDoubleNote: admin.adminRobotDoubleNote,
  adminRobotSuggestUndo: admin.adminRobotSuggestUndo, adminUndoRobotCopies: admin.adminUndoRobotCopies, adminRobotUndoDismiss: admin.adminRobotUndoDismiss,
  // 2.26.0: the payer register, fraud flags, extra time on a contribution, To do's new rows and the "This week" page.
  adminPayers: admin.adminPayers, adminPayerSuggest: admin.adminPayerSuggest, adminPayerDecide: admin.adminPayerDecide, adminPayerSave: admin.adminPayerSave, adminPayerTidy: admin.adminPayerTidy, adminPayerMemory: admin.adminPayerMemory, adminPayerForget: admin.adminPayerForget,
  adminFlags: admin.adminFlags, adminExtraTime: admin.adminExtraTime, adminSetExtraTime: admin.adminSetExtraTime,
  adminTodoMore: admin.adminTodoMore, adminThisWeek: admin.adminThisWeek,
  adminTodoExtras, // 2.63.1: what To do shows besides its lists, in one call that reads the member list once (todoextras.js)
  adminRebuildRoster: admin.adminRebuildRoster, adminRoster, adminRunHoldCheck: admin.adminRunHoldCheck,
  adminRegExtend: admin.adminRegExtend, adminChangePin: admin.adminChangePin, adminPopiaStats: admin.adminPopiaStats,
  adminNames: adminpin.adminNames, adminPinSignIn: adminpin.adminPinSignIn, adminNewPin: admin.adminNewPin,
  // 2.29.0: an admin chooses their PIN with the owner's one-time link; a different full admin confirms a cellphone change.
  adminPinLinkSet: admin.adminPinLinkSet, adminCellDecide: admin.adminCellDecide,
  joinSociety: admin.joinSociety, memberSaveFamily: family.memberSaveFamily, adminAllowFamily: family.adminAllowFamily,
  adminViewAs: admin.adminViewAs, adminSetWaitFrom: admin.adminSetWaitFrom, adminSetWait3From: admin.adminSetWait3From, adminSetRulesVersion: admin.adminSetRulesVersion, adminCreditHistory: admin.adminCreditHistory, adminFixAsked: admin.adminFixAsked, adminFixPaidDate: admin.adminFixPaidDate, adminMoveBankLine: admin.adminMoveBankLine, adminFixProof: admin.adminFixProof, adminReopenPayment: admin.adminReopenPayment,
  // 2.37.0: restore a payment undone by mistake as a copy (a super admin asks, a different full admin approves).
  adminRestorePayment: admin.adminRestorePayment,
  // 2.38.0: a one-time repair, a missing "Used for" credit line (a super admin asks, a different full admin approves).
  adminUsedLineRepair: admin.adminUsedLineRepair,
  // 2.39.1: a one-time repair, the support holds after a restore checked again (a super admin asks, a different full admin approves).
  adminHoldChainRepair: admin.adminHoldChainRepair,
  // 2.40.0: bulk bank line repair (Claude suggests, a super admin checks and asks, a different full admin approves), and the robot's
  // read-only queue of the slips of confirmed payments not seen in the bank.
  adminBankRepairSuggest: admin.adminBankRepairSuggest, adminBankRepair: admin.adminBankRepair, adminBankRepairDrop: admin.adminBankRepairDrop,
  adminRobotBankQueue: admin.adminRobotBankQueue,
  adminStorage: admin.adminStorage, // 2.66.0: files, MB used of the free 1 GB, slips copied to Google Drive and deleted, backups (super admins)
  adminNewPicture: admin.adminNewPicture, adminSwapPictures: admin.adminSwapPictures, // 2.111.0: new statement pictures: Claude sends one, a super admin swaps it in (adminnewpics.js)
  // 2.56.0, Bank vs app: every statement line kept, the gap in groups, the app's certain ties, likely ties asked at once (a different full
  // admin approves: fix kind tieLines), Put back, and the one-time key on old deposits.
  adminSaveBankLines: admin.adminSaveBankLines, adminBankGap: admin.adminBankGap, adminBankEffect: admin.adminBankEffect, adminBankSides: admin.adminBankSides, adminAutoTie: admin.adminAutoTie, adminTieAsk: admin.adminTieAsk, adminTiePutBack: admin.adminTiePutBack, adminBankKeys: admin.adminBankKeys,
  adminCloseMonth: admin.adminCloseMonth, adminReopenMonth: admin.adminReopenMonth, // 2.107.0: close a month, re-open it (two admins; fix kinds closeMonth, reopenMonth)
  // 2.72.0 (auto-linking): the switch for automatic tying, the old one-tap ties to look at, and cash batches.
  adminSetAutoTie: admin.adminSetAutoTie, adminTiesToLook: admin.adminTiesToLook, adminCashBatches: admin.adminCashBatches, adminCashBatch: admin.adminCashBatch,
  // 2.100.0: the cash deposit fees in the ledger: the switch (off unless a super admin switched it on) and what it would add (admincashfee.js).
  adminCashFees: admin.adminCashFees, adminSetCashFees: admin.adminSetCashFees,
  adminSetConfirmBy: admin.adminSetConfirmBy, // 2.103.0: who confirms payments (confirmby.js)
  // 2.101.0: joining fees groups: deposits and joining fees of before 1 December 2026 kept together (adminjoinfees.js; fix kind joinFees).
  adminJoinFees: admin.adminJoinFees, adminJoinFeesAsk: admin.adminJoinFeesAsk,
  adminBankSplit: admin.adminBankSplit, adminBankGroup: admin.adminBankGroup, adminBankPark: admin.adminBankPark, adminBankUnpark: admin.adminBankUnpark, adminOtherCorrect: admin.adminOtherCorrect,
  // 2.41.0: money out from the bank statement booked in the ledger (the lines are saved, Claude or a super admin suggests, a super
  // admin checks and asks, a different full admin approves), and Fix the money (every repair's check on one page).
  adminSaveOutLines: admin.adminSaveOutLines, adminBookOutSuggest: admin.adminBookOutSuggest, adminBookOutDrop: admin.adminBookOutDrop, adminBookOut: admin.adminBookOut,
  adminFixMoney: admin.adminFixMoney,
  // 2.83.0: top up a confirmed payment smaller than its bank line or slip (a full admin asks, a different full admin confirms; Claude only suggests).
  adminTopUps: admin.adminTopUps, adminTopUp: admin.adminTopUp, adminTopUpSuggest: admin.adminTopUpSuggest, adminTopUpDismiss: admin.adminTopUpDismiss,
  // 2.93.0: Put the amount right, less money in the bank (setAmount's shape; a full admin asks, a different full admin confirms in Approvals).
  adminAmountRight: admin.adminAmountRight,
  // 2.39.0: a payment's fold-out in Payments to check (the member's history and warnings) and "Robot, read this".
  adminPayHistory: admin.adminPayHistory, adminRobotAsk: admin.adminRobotAsk,
  // 2.31.0: a second full admin approves risky fixes (fixes.js); the nightly money check; the payout capped at money seen in the bank.
  adminFixDecide, adminMoneyCheck, adminPayoutBanked: payout.adminPayoutBanked, adminPayoutBankedAsk: payout.adminPayoutBankedAsk,
  adminMarkReminded: messages.adminMarkReminded, adminWeekly: messages.adminWeekly, adminSetNotice: messages.adminSetNotice, adminDuplicates: messages.adminDuplicates,
  adminMoneyFigures: money.adminMoneyFigures, adminAdvanceFigures: money.adminAdvanceFigures, adminMarkSeen: money.adminMarkSeen, adminSeenPending: money.adminSeenPending, adminSeenDecide: money.adminSeenDecide, adminWaitingMoney: money.adminWaitingMoney, adminSettleLines: money.adminSettleLines, adminLedger: money.adminLedger, adminOtherAdd: money.adminOtherAdd, adminOtherDecide: money.adminOtherDecide, adminLedgerBackfill: money.adminLedgerBackfill, adminSetPayoutApprovers: payout.adminSetPayoutApprovers, adminPayoutPrepare: payout.adminPayoutPrepare, adminPayoutWithdraw: payout.adminPayoutWithdraw, adminPayoutApprove: payout.adminPayoutApprove, adminPayoutPaid: payout.adminPayoutPaid, adminPayoutProof: payout.adminPayoutProof, adminPayoutCall: payout.adminPayoutCall, adminPayoutFinish: payout.adminPayoutFinish, adminPayoutHeld: payout.adminPayoutHeld, adminLine: admin.adminLine, adminPartsStop: payout.adminPartsStop, adminBankLetterFacts: payout.adminBankLetterFacts, adminNotDuplicate: messages.adminNotDuplicate, helpInfo: messages.helpInfo, joinInfo: messages.joinInfo, adminSetHelpCell: messages.adminSetHelpCell, adminSetLook: messages.adminSetLook, adminSetLoader: admin.adminSetLoader, adminSetSuperAlone: admin.adminSetSuperAlone,
  adminProblems, // 2.64.0: Errors and slow calls (errlog.js), super admins
  // 2.84.0: Claude proposes a fix (the robot only), a full admin accepts it, a different full admin confirms it (adminproposals.js).
  adminProposalAdd: admin.adminProposalAdd, adminProposals: admin.adminProposals, adminProposalOpen: admin.adminProposalOpen, adminProposalDecide: admin.adminProposalDecide,
  adminProposalPutBack: admin.adminProposalPutBack, adminClaudeDid: admin.adminClaudeDid, adminHoldClues: admin.adminHoldClues, adminProposalSwitch: admin.adminProposalSwitch,
  adminHandJoinList: admin.adminHandJoinList, adminHandJoin: admin.adminHandJoin, // 2.109.0: join a bank line to money added by hand (a super admin asks, a second admin approves)
  adminUntieHand: admin.adminUntieHand, // 2.85.0: untie a bank line from money added by hand (a super admin asks, a second admin approves)
  // 2.84.2: Claude leaves flags for the admins (the robot only), full admins and Claude read them, a full admin (a person) dismisses one.
  adminFlagAdd: admin.adminFlagAdd, adminClaudeFlags: admin.adminClaudeFlags, adminFlagDismiss: admin.adminFlagDismiss,
  // 2.87.0: one approvals inbox (adminapprovals.js): the list, expanding a row (its slip and bank line, logged), several decided at once
  // (each through its own route), and "Ask Claude to fix this" (admins ask; Claude reads the asks and marks one answered, nothing more).
  adminApprovals, adminApprovalOpen, adminApprovalsDecide, adminClaudeAsk, adminClaudeAsks,
  // 2.91.1: undo confirmed other money (asked here, approved as a fix), and reject several payments to check at once.
  adminOtherUndo: admin.adminOtherUndo, adminRejectPayments: admin.adminRejectPayments,
  memberRefTip, adminRefTips, // 2.70.0: the BP number as the bank reference: Home's card and the admins' reminder list (reftip.js)
};
/** 2.64.0: every action's name, for the unit test that checks each one is sorted into reads and changes (oplog.js). */
export const ACTION_NAMES = Object.keys(ACTIONS);

/**
 * The midnight job's key (2.29.0): a server secret in the database vault (server_secret('cron_key')). The database's own scheduled job
 * reads it there and sends it as x-cron-key (migration 20261219120000_cron_key.sql); nobody else has it.
 */
async function cronKeyOk(sent) {
  const k = String(sent || '');
  if (!k || !env.secret) return false;
  const want = String((await env.secret('cron_key').catch(() => '')) || '');
  return !!want && codes.sameHash(await codes.digestHex('SHA-256', k), await codes.digestHex('SHA-256', want));
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-member-token, x-admin-token, x-robot-key, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};
// 2.81.0: no-store: an answer (a pay link's page, a member's details) is never kept by a browser or anything in between.
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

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

/**
 * A member session stops working at once when the member leaves or gets a new secret code (checked on every request, like an admin's
 * PIN version). 2.29.0: every session carries the code's version (cv), the 12-hour ones and "view as member" too, not only the ones
 * kept on the member's own phone. A 12-hour session from before 2.29.0 has no cv: it still ends when the member leaves, and lasts at
 * most 12 hours anyway.
 */
export async function memberStillValid(c) {
  const d = (await env.db.doc(`societies/${c.sid}/members/${c.bp}`).get()).data();
  if (!d || d.status === 'left') return false;
  return !('cv' in c) && !c.trusted ? true : (Number(d.cv) || 0) === (Number(c.cv) || 0);
}

/** A super admin's "view as member" session works only while that admin is still a full, super admin. */
async function viewerStillSuper(c) {
  const a = (await env.db.doc(`societies/${c.sid}/admins/${String(c.viewAs).toLowerCase()}`).get()).data();
  return !!a && a.role === 'full' && a.super === true;
}

async function caller(req) {
  // The robot's key is checked first and alone: a wrong key is refused, never read as "not signed in".
  const rk = req.headers.get('x-robot-key');
  if (rk !== null) return robot.robotFromKey(rk);
  const m = req.headers.get('x-member-token');
  if (m) {
    const c = await signin.verifyMemberToken(m);
    // Any member session stops working when the member leaves or is given a new secret code (2.29.0: not only "own phone" ones).
    if (c && !(await memberStillValid(c))) return null;
    if (c && c.viewAs && !(await viewerStillSuper(c))) return null;
    return c;
  }
  const a = req.headers.get('x-admin-token');
  if (a) return signin.verifyAdminToken(a);
  const bearer = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!bearer || bearer === env.publicKey || bearer.split('.').length !== 3) return null;
  return adminFromToken(bearer);
}

/** What the usage page counts when it succeeds. */
const COUNTED = { memberSignIn: 'signIn', submitPayment: 'slip', adminRecordCash: 'cash', submitRequest: 'claim', memberSaveFamily: 'family', acceptPopia: 'popia' };
/** What a super admin viewing as a member may call: reads, the two public facts the member page asks for, and the member's own requests (read only). 2.120.1: the page's
 *  own list (backend.js VIEW_CALLS) names the same calls, or the page hides a part without a word (a unit test compares the two). */
export const VIEW_CALLS = new Set(['read', 'helpInfo', 'joinInfo', 'memberRequests', 'memberHold', 'memberBoost']); // memberBoost: 'give' refuses a view itself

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
  if (url.pathname.endsWith('/archive')) {
    const r = await archiveSlips(req.headers.get('authorization'), body);
    return json(r.status, r.body);
  }

  const fn = String((body && body.fn) || '');
  const data = (body && body.data) || {};
  if (fn === 'ping') return json(200, { result: 'ok', version: VERSION }); // the 6-hourly keep-alive ping (see the keep_warm migration)
  if (fn === 'dailyCheck') { // the midnight job; safe to repeat. 2.29.0: only the database's own job, which sends the cron key.
    if (!(await cronKeyOk(req.headers.get('x-cron-key')))) return json(403, { error: { code: 'permission-denied', message: 'Not allowed.' } });
    try { return json(200, { result: await dailyCheck() }); } catch (e) { console.error('dailyCheck', e); return json(500, { error: { code: 'internal', message: 'Check failed.' } }); }
  }
  if (fn === 'holdCheck') { // 2.30.0: the hold check every 15 minutes (the database's own job, with the same cron key); cheap when nothing is due
    if (!(await cronKeyOk(req.headers.get('x-cron-key')))) return json(403, { error: { code: 'permission-denied', message: 'Not allowed.' } });
    try { return json(200, { result: await holdCheck() }); } catch (e) { console.error('holdCheck', e); return json(500, { error: { code: 'internal', message: 'Check failed.' } }); }
  }
  let token = null;
  if (fn === 'trackView') { // a page says which screens were opened (anonymous counts; see usage.recordViews)
    const ip = clientIp(req);
    await usage.recordViews({ sid: data.sid, side: data.side, screens: data.screens || (data.screen ? [data.screen] : []) }, ip);
    return json(200, { result: null });
  }
  if (fn === 'clientIssue') { // a page tells us it broke (or could not reach us); kept for Errors and slow calls (errlog.js)
    try {
      token = await caller(req).catch(() => null);
      const clean = (s, n) => String(s == null ? '' : s).replace(/[^\w ./:#-]/g, '').slice(0, n);
      const code = clean(data.code, 30), what = clean(data.what, 60), screen = clean(data.screen, 30);
      const detail = String(data.detail == null ? '' : data.detail).replace(/[^\w ./:#'()\[\]$-]/g, '').slice(0, 140);
      // 2.64.0: what went wrong on the page (type), whether the phone was online, the phone kind (a short form such as "Android 13
      // Chrome"), and the request id of the server's reply, so the page's report and the server's record are one row.
      const type = ['server', 'script', 'chunk', 'promise', 'timeout', 'offline', 'network'].includes(data.type) ? data.type : 'server';
      const net = data.level === 'network' || type === 'timeout' || type === 'offline' || type === 'network';
      const phone = clean(data.phone, 40), online = data.online === false ? 'offline' : data.online === true ? 'online' : '';
      const message = `The page saw ${Number(data.status) || 'no'} reply${code ? ` (${code})` : ''} on ${clean(data.action, 30) || 'an action'}${what ? ` ${what}` : ''}${screen ? `, screen ${screen}` : ''}, version ${clean(data.version, 12)}${detail ? `. ${detail}` : ''}${phone ? `. Phone: ${phone}` : ''}${online ? `, ${online}` : ''}`;
      const ctx = cleanCtx({ s: screen, p: data.pid, v: data.version });
      const rid = /^[a-z0-9]{8}$/.test(String(data.rid || '')) ? data.rid : '';
      const ms = Number(data.ms) > 0 ? Math.min(Number(data.ms), 600e3) : null;
      await recordIssue(token, `browser:${clean(data.action, 30)}`, { sid: data.sid }, { code: type, message }, { level: net ? 'network' : 'fault', kind: 'browser', rid, ms, ctx, message });
    } catch { /* reporting must never fail the page */ }
    return json(200, { result: null });
  }
  // 2.64.0: each call gets a short id (sent back with an error) and is timed; what the page says about itself (screen, page load,
  // version) comes in body.ctx. A call slower than SLOW_MS is kept as "slow" even when it worked. The local test stack only may lower
  // the limit for one call (x-test-slow-ms), so the integration test need not wait 3 seconds.
  const t0 = Date.now(), rid = newRid(), ctx = cleanCtx(body && body.ctx);
  const slowMs = env.local && Number(req.headers.get('x-test-slow-ms')) > 0 ? Number(req.headers.get('x-test-slow-ms')) : SLOW_MS;
  const issue = (e, level) => recordIssue(token, fn, data, e, { level, rid, ms: Date.now() - t0, ctx });
  try {
    token = await caller(req);
    // Viewing as a member changes nothing, whatever the action (member.js refuses it again).
    if (token && token.viewAs && !VIEW_CALLS.has(fn)) throw new ApiError('permission-denied', VIEW_ONLY);
    // The robot: only its few actions, at most robot.ROBOT_PER_HOUR an hour, each call kept (robot.js).
    if (token && token.robot) await robot.robotGate(fn, data);
    let result;
    if (fn === 'read') result = await read(token, data);
    // ip (2.29.0): the caller's internet address, for the wrong-try limits (throttle.js keeps only a peppered hash of it).
    else if (ACTIONS[fn]) result = await ACTIONS[fn]({ auth: token ? { uid: token.uid || '', token } : null, data, ip: clientIp(req) });
    else throw new ApiError('not-found', 'Unknown action.');
    if (COUNTED[fn]) await usage.track(String(data.sid || (token && token.sid) || ''), COUNTED[fn], fn === 'memberSignIn' ? codes.normBp(data.bp) : undefined);
    if (token && token.robot) await robot.robotRecord(fn, data, null);
    if (Date.now() - t0 > slowMs) await issue(null, 'slow');
    return json(200, { result: result === undefined ? null : result });
  } catch (e) {
    if (token && token.robot && !(e && e.code === 'resource-exhausted')) await robot.robotRecord(fn, data, e); // past the hourly limit nothing more is written
    if (e instanceof ApiError && levelOf(e) === 'refusal') {
      await issue(e, 'refusal');
      if (fn === 'memberSignIn' && e.code === 'permission-denied') await usage.track(String(data.sid || ''), 'signInFail');
      if ((fn === 'memberSignIn' || fn === 'memberLinkSignIn') && e.reason) await usage.track(String(data.sid || ''), e.reason); // counts only, no BP number
      return json(STATUS[e.code] || 400, { error: { code: e.code, message: e.message, rid } });
    }
    console.error(fn, rid, e);
    await issue(e, 'fault');
    // 2.30.0: a read that would have left rows out failed on purpose (store.js): say so plainly, so nobody trusts a page without it.
    if (e instanceof StoreError && /^Too many rows/.test(String(e.message))) return json(500, { error: { code: 'internal', message: e.message, rid } });
    if (e instanceof ApiError) return json(500, { error: { code: 'internal', message: e.message, rid } }); // an internal error we wrote ourselves
    return json(500, { error: { code: 'internal', message: 'Something went wrong. Please try again.', rid } });
  }
}
