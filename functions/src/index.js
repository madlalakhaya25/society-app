// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Cloud Functions for society-app. All run in Johannesburg, next to the data.
'use strict';
const { setGlobalOptions } = require('firebase-functions/v2');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { defineSecret } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const codes = require('./codes');

initializeApp();
const db = getFirestore();
// Keep costs predictable: few instances, small memory, no always-on instances.
setGlobalOptions({ region: 'africa-south1', maxInstances: 10, memory: '256MiB' });

const CODE_PEPPER = defineSecret('CODE_PEPPER');
const SID_RE = /^[a-z0-9-]{3,40}$/;
const NO_MATCH = 'We could not match those details. Please check your BP number, cellphone number and secret code, or ask an admin for help.';

/**
 * Member sign-in: BP number + cellphone + secret code -> a token that can read only this member's data.
 * Wrong codes block only that member (5 an hour, 15 in 6 hours). Admins are alerted when many codes fail.
 */
exports.memberSignIn = onCall({ secrets: [CODE_PEPPER], enforceAppCheck: false }, async (req) => {
  const sid = String(req.data?.sid || '');
  const bp = codes.normBp(req.data?.bp);
  const cell = codes.normCell(req.data?.cell);
  const code = String(req.data?.code || '').trim();
  if (!SID_RE.test(sid) || !bp || !cell || !/^\d{4,6}$/.test(code)) throw new HttpsError('invalid-argument', NO_MATCH);

  const now = Date.now();
  const memberRef = db.doc(`societies/${sid}/members/${bp}`);
  const codeRef = db.doc(`societies/${sid}/private/codes/members/${bp}`);
  const limitRef = db.doc(`societies/${sid}/private/limits/members/${bp}`);

  const [m, c, l] = await db.getAll(memberRef, codeRef, limitRef);
  const fails = codes.pruneFails((l.exists && l.data().fails) || [], now);
  if (codes.isBlocked(fails, now)) {
    throw new HttpsError('resource-exhausted', 'Too many wrong tries for this BP number. Please wait an hour, or ask an admin for help.');
  }

  const ok = m.exists && c.exists && m.data().status !== 'left' && codes.normCell(m.data().cell) === cell &&
    codes.sameHash(c.data().hash, codes.hashCode(CODE_PEPPER.value(), sid, bp, code));

  if (!ok) {
    fails.push(now);
    await limitRef.set({ fails }, { merge: true });
    await countSocietyFailure(sid, now);
    throw new HttpsError('permission-denied', NO_MATCH);
  }
  if (fails.length) await limitRef.set({ fails: [] }, { merge: true });

  const token = await getAuth().createCustomToken(`m:${sid}:${bp}`, { role: 'member', sid, bp });
  return { token };
});

/** Society-wide wrong-code counter: alerts admins at 30, 100 and 300 an hour; never closes the site. */
async function countSocietyFailure(sid, now) {
  const ref = db.doc(`societies/${sid}/private/limits`);
  const hourKey = Math.floor(now / codes.HOUR);
  await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() || {};
    const n = d.hourKey === hourKey ? (d.count || 0) + 1 : 1;
    tx.set(ref, { hourKey, count: n }, { merge: true });
    if (codes.LIMITS.alertAt.includes(n)) {
      tx.create(db.collection(`societies/${sid}/log`).doc(), {
        at: FieldValue.serverTimestamp(), admin: 'System', action: 'Possible code guessing',
        details: `${n} wrong secret codes in the last hour, across members. Only the members being guessed are blocked.`,
      });
    }
  });
}

/**
 * Keep each admin's sign-in token in step with societies/{sid}/admins/{uid}.
 * Removing the document removes access at the admin's next request.
 */
// (Not loaded in the local test emulator, whose Firestore-trigger setup cannot run behind this build machine's proxy.)
if (!process.env.FUNCTIONS_EMULATOR) exports.syncAdminClaims = onDocumentWritten('societies/{sid}/admins/{uid}', async (event) => {
  const { sid, uid } = event.params;
  const after = event.data?.after?.exists ? event.data.after.data() : null;
  let user;
  try { user = await getAuth().getUser(uid); } catch (e) { return; }
  const admin = { ...((user.customClaims && user.customClaims.admin) || {}) };
  if (after && ['full', 'limited'].includes(after.role)) admin[sid] = after.role; else delete admin[sid];
  await getAuth().setCustomUserClaims(uid, { ...(user.customClaims || {}), admin });
  if (!after) await getAuth().revokeRefreshTokens(uid);
});

// Member-side actions (privacy acceptance, proof of payment, report a death, request status, find my BP number).
Object.assign(exports, require('./member'));
