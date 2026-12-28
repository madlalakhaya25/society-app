// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.111.0, new statement pictures (the owner, 28 Dec 2026). The pictures of a bank statement line that Claude made (tools/money/proof.py) and
// added to payments recorded from the statement showed the society's balance, and other people's lines above and below. No member can open
// one, but an admin could pass one on. So each gets a new picture with its own line only, in two steps:
//   1. adminNewPicture (Claude, the robot): a new picture of such a payment is stored beside the old one and waits (payment.newPicture).
//      The old one stays the proof. Claude can never swap or delete one;
//   2. adminSwapPictures (a super admin, Storage and backups): the new picture becomes the proof, and the old file is deleted for good.
// Only the picture changes: no money, status, hold, credit, bank line tie or "seen" mark, so it may also be done in a closed month
// (closemonth.js). Never a member's slip or a proof a person added: toolPicture is the one rule, asked again at each step.
import * as ledger from './ledger.js';
import { onCall, fail, db, env, HttpsError } from './core.js';
import { asAdmin, log } from './adminauth.js';
import { asSuper } from './adminsuper.js';
import { isOwnBp } from './alone.js';
import { saveProof } from './adminpay.js';
import { takeFile, fileHashOf, MAX_PAY_BYTES } from './member.js';
import { ROBOT_EMAIL } from './robot.js';
import { WAITING } from './proposals.js';

/** At most this many payments in one press (the page sends the rest after it). */
export const SWAP_MAX = 25;
const PAY_NO = /^P-\d{4,6}$/;
const payRef = (sid, no) => db().doc(`societies/${sid}/payments/${no}`);
/** The fields of a payment the lists here need (every payment is read). */
const FIELDS = ['no', 'bp', 'source', 'file', 'slipLink', 'oldProofs', 'archived', 'driveUrl', 'proofAddedBy', 'proofAddedVia', 'newPicture', 'pictureSwapped', 'doubles'];
const paysOf = (sid) => ledger.allData(ledger.only(db().collection(`societies/${sid}/payments`), FIELDS), 'no', 'payments');

/** A PNG in this payment's own folder, with the name the app gives a proof added later (adminpay.js saveProof). Never a slip as sent. */
export function isPicturePath(sid, no, path) {
  if (!/^[a-z0-9-]{3,40}$/.test(String(sid || '')) || !PAY_NO.test(String(no || ''))) return false;
  return new RegExp(`^societies/${sid}/payments/${no}/${no} BP-\\d{3,6} proof-\\d{13}\\.png$`).test(String(path || ''));
}
/**
 * Is the proof of this payment a statement picture that Claude made and added? '' when it is, else why not. Any status. If in doubt it is
 * not: a member's slip, a proof a person added or replaced, a PDF or a JPG, and a file that was copied to Google Drive as an old slip
 * or deleted are never touched. (A proof replaced by a super admin keeps proofAddedVia, so who added it and oldProofs are looked at too.)
 */
export function toolPicture(sid, p) {
  if (!p) return 'payment not found';
  if (p.source !== 'statement') return 'it was not recorded from the bank statement';
  if (p.slipLink) return "it has the member's own slip";
  if (p.proofAddedVia !== ROBOT_EMAIL || !/^Claude for /.test(String(p.proofAddedBy || ''))) return 'its proof was not added by Claude';
  if (Array.isArray(p.oldProofs) && p.oldProofs.length) return 'its proof was replaced by a person';
  if (!p.file || p.archived || p.driveUrl) return 'its file is in Google Drive or was deleted';
  return isPicturePath(sid, p.no, p.file) ? '' : 'its proof is not a PNG picture that Claude added';
}
/** Why the waiting picture of this payment cannot be swapped in ('' when it can). */
function swapStop(sid, p) {
  const np = (p || {}).newPicture;
  if (!np || !isPicturePath(sid, p.no, np.file)) return 'no new picture waits';
  return toolPicture(sid, p) || (np.of !== p.file ? 'its picture was changed after the new one was sent' : '');
}
/** The old picture that is still to be deleted after a swap, or ''. */
const leftOf = (p) => String(((p || {}).pictureSwapped || {}).oldFile || '');

/**
 * The only place a picture is deleted. It refuses (throws) any file that is not a PNG proof in this payment's own folder, and one that is
 * still in use: the payment's proof, its waiting picture, a kept older proof or bank picture, or the proof of any other payment.
 */
async function dropPicture(sid, no, path) {
  if (!isPicturePath(sid, no, path)) throw new Error(`Not a picture of ${no}: it was not deleted.`);
  const p = (await payRef(sid, no).get()).data();
  const inUse = !p || [p.file, (p.newPicture || {}).file, (p.bankPicture || {}).file, ...(p.oldProofs || []).map((x) => x && x.file)].includes(path)
    || (await db().collection(`societies/${sid}/payments`).where('file', '==', path).limit(1).get()).docs.length > 0;
  if (inUse) throw new Error(`The picture of ${no} is still in use: it was not deleted.`);
  await env.files.remove(path);
}

/**
 * Claude (the robot) only. { op: 'list' }: the payments whose picture may get a new one, those with one waiting, and those swapped already
 * (numbers only). { op: 'add', no, file }: the new picture (PNG), kept beside the old one until a super admin swaps it. Nothing
 * else on the payment changes. Sent again: it replaces the one that waits.
 */
export const adminNewPicture = onCall(async (req) => {
  const { sid, op, no, file } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  if (admin.robot !== true) throw new HttpsError('permission-denied', 'Only Claude sends new statement pictures. A person adds a proof on the payment.');
  if (op === 'list') {
    const fit = (await paysOf(sid)).filter((p) => !toolPicture(sid, p)), nos = (f) => fit.filter(f).map((p) => p.no).sort();
    return { todo: nos((p) => !p.newPicture && !p.pictureSwapped), waiting: nos((p) => p.newPicture), swapped: nos((p) => !p.newPicture && p.pictureSwapped) };
  }
  if (op !== 'add') fail('Unknown step.');
  if (!PAY_NO.test(String(no || ''))) fail('Payment not found.');
  const ref = payRef(sid, no), p = (await ref.get()).data(), refuse = (why) => fail(`${no}: ${why}. Claude (the robot) may only send a new picture for one it made itself.`);
  if (toolPicture(sid, p)) refuse(toolPicture(sid, p));
  const f = takeFile(file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please make the picture smaller.');
  if (f.type !== 'image/png') fail('A new statement picture must be a PNG.');
  const hash = await fileHashOf(f.buf);
  if (hash === p.fileHash) fail(`${no}: this is the picture it has already.`);
  if (p.newPicture && p.newPicture.fileHash === hash) return { ok: true, no, same: true };
  const twin = (await db().collection(`societies/${sid}/payments`).where('newPicture.fileHash', '==', hash).limit(5).get()).docs.map((d) => d.data()).find((x) => x.no !== no);
  if (twin) fail(`Possible duplicate: this picture already waits for ${twin.no}. Use the picture of this payment's own statement line.`);
  const { path, fileHash } = await saveProof(sid, p, file, false); // the usual check: the same file on another payment is refused
  let before = '';
  try {
    before = await db().runTransaction(async (tx) => {
      const now = (await tx.get(ref)).data();
      if (toolPicture(sid, now)) refuse(toolPicture(sid, now));
      if (now.file !== p.file) refuse('its picture changed meanwhile');
      tx.update(ref, { newPicture: { file: path, fileHash, of: now.file, at: new Date(), by: admin.name } });
      log(sid, admin, 'Sent a new statement picture', `${no} ${now.bp}: it waits for a super admin. The proof did not change`, tx);
      return String((now.newPicture || {}).file || '');
    });
  } catch (e) {
    await dropPicture(sid, no, path).catch((x) => console.error('new picture', no, x && x.message));
    throw e;
  }
  if (before && before !== path) await dropPicture(sid, no, before).catch((e) => console.error('new picture', no, e && e.message));
  return { ok: true, no, replaced: !!before };
});

/** The swap of one payment's picture, everything looked at again in the save. Returns '' or why it was left. */
async function swapOne(sid, admin, no) {
  return db().runTransaction(async (tx) => {
    const ref = payRef(sid, no), p = (await tx.get(ref)).data(), why = swapStop(sid, p);
    if (why) return why;
    tx.update(ref, { file: p.newPicture.file, fileHash: p.newPicture.fileHash, newPicture: null, pictureSwapped: { at: new Date(), by: admin.name, oldHash: p.fileHash || '', oldFile: p.file } });
    log(sid, admin, 'Swapped the statement picture of a payment', `${no} ${p.bp}: the new one shows only its own bank line. Only the picture changed`, tx);
    return '';
  });
}
/**
 * After a swap: other payments that keep where the old picture was (doubles: "Possible double of …, open the proof") get the new one, then
 * the old file is deleted, and only then is it taken off the trace. Whatever fails, the trace still has it and the next press goes on here.
 */
async function finish(sid, nos) {
  const pays = await paysOf(sid), left = new Map(pays.filter((p) => nos.includes(p.no) && leftOf(p)).map((p) => [leftOf(p), p])), done = [], failed = [], stuck = new Set();
  const old = (d) => (d && left.has(d.file) ? d.file : '');
  for (const h of pays.filter((x) => (x.doubles || []).some(old))) {
    try {
      await db().runTransaction(async (tx) => {
        const now = (await tx.get(payRef(sid, h.no))).data();
        tx.update(payRef(sid, h.no), { doubles: (now.doubles || []).map((d) => (old(d) ? { ...d, file: left.get(d.file).file } : d)) });
      });
    } catch (e) { console.error('picture swap', h.no, e && e.message); h.doubles.filter(old).forEach((d) => stuck.add(d.file)); }
  }
  for (const [path, p] of left) {
    try {
      if (stuck.has(path)) throw new Error('another payment still names it');
      await dropPicture(sid, p.no, path);
      await db().runTransaction(async (tx) => {
        const now = (await tx.get(payRef(sid, p.no))).data();
        if (leftOf(now) !== path) return;
        const { oldFile, ...trace } = now.pictureSwapped;
        tx.update(payRef(sid, p.no), { pictureSwapped: trace });
      });
      done.push(p.no);
    } catch (e) { console.error('picture swap', p.no, e && e.message); failed.push(p.no); }
  }
  return { done, failed };
}

/** The payments an open proposal of Claude, or a fix two admins make, rests on: its picture is part of what they agreed to. */
async function inProposal(sid) {
  const open = (await db().collection(`societies/${sid}/proposals`).where('status', 'in', [...WAITING]).limit(1000).get()).docs.map((d) => d.data());
  return new Set(open.map((x) => x && x.target && x.target.payNo).filter(Boolean));
}

/**
 * Super admins only. With no numbers: the list, each with its old and new picture. { nos }: swap these (at most SWAP_MAX) and delete the old
 * pictures for good. Safe to press again: what is done is left alone, and an old picture that could not be deleted is tried again. Never
 * for your own membership. Returns { swapped, deleted, left: [{ no, why }] }.
 */
export const adminSwapPictures = onCall(async (req) => {
  const { sid, nos } = req.data || {};
  const { admin } = await asSuper(req, sid);
  if (nos === undefined) {
    const [pays, held] = await Promise.all([paysOf(sid), inProposal(sid)]);
    const rows = pays.filter((p) => p.newPicture || leftOf(p)).map((p) => {
      const why = isOwnBp(admin, p.bp) ? 'your own membership: a different super admin does it' : leftOf(p) ? '' : swapStop(sid, p) || (held.has(p.no) ? 'a fix waits for it: decide that first' : '');
      return { no: p.no, bp: p.bp, old: leftOf(p) || p.file || '', fresh: leftOf(p) ? p.file : p.newPicture.file, ...(leftOf(p) ? { again: true } : {}), ...(why ? { why } : {}) };
    });
    return { rows: rows.sort((a, b) => (a.no < b.no ? -1 : 1)), max: SWAP_MAX };
  }
  const list = [...new Set(Array.isArray(nos) ? nos.map(String) : [])];
  if (!list.length || list.length > SWAP_MAX || !list.every((n) => PAY_NO.test(n))) fail(`Choose 1 to ${SWAP_MAX} payments.`);
  const held = await inProposal(sid), swapped = [], left = [], mine = [];
  for (const no of list) {
    const p = (await payRef(sid, no).get()).data();
    if (!p) { left.push({ no, why: 'payment not found' }); continue; }
    if (isOwnBp(admin, p.bp)) { left.push({ no, why: 'your own membership: a different super admin does it' }); continue; }
    mine.push(no);
    if (leftOf(p)) continue; // the old picture of the last swap goes first
    if (!p.newPicture && p.pictureSwapped) continue; // done
    const why = held.has(no) ? 'a fix waits for it: decide that first' : await swapOne(sid, admin, no);
    if (why) left.push({ no, why }); else swapped.push(no);
  }
  const { done, failed } = await finish(sid, mine);
  if (done.length) await log(sid, admin, 'Deleted old statement pictures', `${done.length}: ${done.join(', ')}`);
  for (const no of failed) left.push({ no, why: 'the old picture could not be deleted. Press again' });
  return { ok: true, swapped, deleted: done, left };
});
