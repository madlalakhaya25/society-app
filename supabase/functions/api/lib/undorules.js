// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Undoing a confirmed payment Claude said is a copy of another (robotUndo, robotread.js): who may accept the suggestion and who may confirm
// it. One set of rules for both places it is done: Approvals (adminapprovals.js; the rules were in approvals.js from 2.87.0 to 2.88.9)
// and To do > Payments recorded twice (admindoubles.js). Pure rules, tested in tests/unit/alone.test.mjs and approvals.test.mjs.
import { isAlone } from './alone.js';

const low = (e) => String(e || '').toLowerCase();

/**
 * Claude's undo suggestion (robotUndo, a payment recorded twice), as step B in the inbox (step A, accept, is kept on the suggestion).
 * It needs two, here and (2.89.0) under Payments recorded twice on To do (undoStep): never the admin who accepted it, never the admin
 * Claude works for, never who recorded the copy or added its proof, never about their own membership.
 * 2.89.0: a super admin who confirms alone (admin.alone, alone.js) passes the first three; never their own membership.
 */
export function undoConfirmBlock(p, admin, bossEmail = '') {
  const no = (p && p.no) || 'This payment', u = (p && p.robotUndo) || null, me = low(admin && admin.email);
  if (!admin || admin.robot) return 'Claude (the robot) cannot do this. A person must do it in the app.';
  if (!u || u.dismissed) return `${no} has no suggestion to undo it any more.`;
  if (!u.accepted) return `${no} must be accepted by a full admin first.`;
  const alone = isAlone(admin);
  if (!alone && me && me === low(u.accepted.byEmail)) return `You accepted ${no}. A different full admin must confirm it.`;
  if (!alone && me && me === low(bossEmail)) return `Claude works for you, so you can accept its suggestions but never confirm them. A different full admin confirms ${no}.`;
  if (!alone && madeBy(p, admin)) return `You recorded or added ${no}. A different full admin must confirm it.`;
  if (admin.bp && String(admin.bp).toUpperCase() === String(p.bp || '').toUpperCase()) return `${no} is about your own membership. A different admin must confirm it.`;
  return '';
}
/**
 * Did this admin record the payment or add its proof? 2.87.2: by email (recordedBy, recordedByEmail, proofAddedByEmail), and by name as a
 * fallback, whatever the capitals and spaces (some records keep a name in recordedBy, or only recordedByName and proofAddedBy).
 */
export function madeBy(p, admin) {
  if (!p || !admin) return false;
  const me = low(admin.email), name = sameName(admin.name);
  if (me && [p.recordedBy, p.recordedByEmail, p.proofAddedByEmail].filter(Boolean).map(low).includes(me)) return true;
  return !!name && [p.recordedBy, p.recordedByName, p.proofAddedBy].filter((x) => x && !String(x).includes('@')).map(sameName).includes(name);
}
const sameName = (n) => String(n || '').replace(/\s+/g, ' ').trim().toLowerCase();
/** Accepting Claude's undo suggestion (step A): any full admin, a person, never for their own membership, once. */
export function undoAcceptBlock(p, admin) {
  const no = (p && p.no) || 'This payment', u = (p && p.robotUndo) || null;
  if (!admin || admin.robot) return 'Claude (the robot) cannot do this. A person must do it in the app.';
  if (!u || u.dismissed) return `${no} has no suggestion to undo it any more.`;
  if (u.accepted) return `${no} was already accepted by ${u.accepted.by || 'an admin'}: waiting for a second admin to confirm it.`; // 2.88.2
  if (admin.bp && String(admin.bp).toUpperCase() === String(p.bp || '').toUpperCase()) return `${no} is about your own membership. A different admin must deal with it.`;
  return '';
}
/**
 * 2.89.0 (the owner, 26 Dec 2026: "super admin can do it alone.. or two normal admins"): what this admin's press under Payments recorded
 * twice (To do; admindoubles.js adminUndoRobotCopies, whoever calls it) does with one of Claude's undo suggestions, by the rules above:
 * { step: 'accept' | 'undo', block: '' or why not, alone }.
 *   not accepted yet   'accept': kept on the suggestion (robotUndo.accepted, the same record as Approvals); nothing is undone
 *   accepted           'undo', by a different full admin (undoConfirmBlock)
 *   a super admin who confirms alone: 'undo' at once, accepted or not. alone: true when two people would have been needed otherwise.
 */
export function undoStep(p, admin, bossEmail = '') {
  const u = (p && p.robotUndo) || null;
  if (isAlone(admin)) {
    const seen = u && !u.accepted ? { ...p, robotUndo: { ...u, accepted: { by: '', byEmail: '' } } } : p;
    return { step: 'undo', block: undoConfirmBlock(seen, admin, bossEmail), alone: !(u && u.accepted) || !!undoConfirmBlock(p, { ...admin, alone: false }, bossEmail) };
  }
  if (!u || u.dismissed || !u.accepted) return { step: 'accept', block: undoAcceptBlock(p, admin), alone: false };
  return { step: 'undo', block: undoConfirmBlock(p, admin, bossEmail), alone: false };
}
