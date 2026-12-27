// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.102.0, one payment, not two (the owner, 27 Dec 2026: "when we record and then when the member uploads the same payment, we should not
// necessarily reject the members but find a way to swallow it and link it to the one we recorded"). An admin recorded a payment from the
// bank statement; later the slip of the same payment arrives. slipmatch.js says when a slip may belong to it. Two ways to link it:
//   - the member says so on Pay ("Is this the same payment?" Yes): linkFromMember. No new payment is made; the slip becomes the proof of
//     the recorded one. The server decides again inside the save, whatever the phone says: only their own payment, recorded from the bank,
//     still counting, with no slip of theirs, the same money within 3 days. If it no longer fits, the slip is saved as a payment to
//     check, with a note for the admins;
//   - an admin says so for a slip that came in as its own payment (an older app version, a payment kept on the phone without signal, or
//     recorded after the member sent it): adminLinkSlip (adminlinkslip.js). That payment is closed quietly, as "Withdraw my recording" does (withdraw.js:
//     status 'withdrawn'; the member never reads that it was not accepted), and its slip moves to the recorded one, in one save.
// The recorded payment keeps its amount, what it paid, its status and its dates; no credit, hold or ledger entry changes. So a wrong Yes
// does no harm: a second real payment has its own bank line, which stays free and still shows as not recorded.
// Here: what the member says, and what the recorded payment becomes. adminlinkslip.js: what an admin says.
import { db, env } from './core.js';
import { log, memberBy } from './adminauth.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { takeFile, fileHashOf, checkSlip, helpChosen, MAX_PAY_BYTES } from './member.js';
import { wantsSlip, slipFits, bankPictureOnly } from './slipmatch.js';
import { rand, fmtDay } from './fmt.js';

export const PAY_NO = /^P-\d{4,6}$/;
export const payRef = (sid, no) => db().doc(`societies/${sid}/payments/${no}`);
/** Where the recorded payment is, for the log. */
export const state = (p) => (p.status === 'confirmed' ? 'confirmed' : 'waiting for a check');
/** Does a fix waiting for a second admin (or running) name this payment? */
export const inFix = (no, fixes) => (fixes || []).some((f) => new RegExp(`\\b${no}\\b`).test(JSON.stringify(f || {})));
const openFixes = (sid) => db().collection(`societies/${sid}/fixes`).where('status', 'in', ['to-check', 'running']).limit(500).get().then((x) => x.docs.map((d) => d.data()));

/**
 * What the recorded payment becomes when a slip is linked to it: the slip, who sent it and when. Never its amount, items, status or dates.
 * The picture of the statement line that Claude added stays on it as bankPicture. slip: { file, fileHash, phash }; from: whose slip it is.
 */
export function slipFields(rec, slip, from) {
  const picture = bankPictureOnly(rec) ? { bankPicture: { file: rec.file || '', ...(rec.driveUrl ? { driveUrl: rec.driveUrl } : {}), by: rec.proofAddedBy || '' } } : {};
  return { ...picture, ...(rec.archived || rec.driveUrl ? { archived: null, driveUrl: null } : {}), file: slip.file, fileHash: slip.fileHash || '', phash: slip.phash || '',
    proofAddedBy: from.by, proofAddedByEmail: from.byEmail || '', proofAddedVia: null, proofAddedAt: from.at, slipLink: from };
}

/* ---------------- the member says it is the same payment ---------------- */

/** Why this slip cannot be linked to the member's recorded payment ('' when it can). */
function memberStop(rec, bp, slip) {
  if (!rec || rec.bp !== bp) return 'it is not one of their payments';
  if (!wantsSlip(rec)) return !rules.LIVE.includes(rec.status) ? 'it no longer counts' : 'it has a slip already';
  return slipFits(rec, slip) ? '' : 'the amount or the date is not the same';
}

/**
 * submitPayment with sameAs: 'P-…' (the member said Yes on Pay). Returns { result } when the slip is linked, or { note } for the admins when
 * the slip must be saved as a payment to check instead (saveSlip). The member is never refused because of the link.
 */
export async function linkFromMember(sid, bp, d) {
  const no = String(d.sameAs || '');
  if (!PAY_NO.test(no)) return { note: '' };
  const other = (why) => ({ note: `The member says this is the same payment as ${no}. The slip was not linked: ${why}. Check both` });
  checkSlip(d);
  // Help to finish or the boost pot is chosen for a new payment: it cannot be put on one that is recorded already.
  if (helpChosen(d).length || d.pot === true) return other('this one also gives help');
  const slip = { amount: Math.round(Number(d.amount) * 100) / 100, paidOn: String(d.paidOn), method: String(d.method || '') };
  const first = memberStop((await payRef(sid, no).get()).data(), bp, slip);
  if (first) return other(first);
  const f = takeFile(d.file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please send a photo of the slip instead.');
  const fileHash = await fileHashOf(f.buf), phash = /^[0-9a-f]{16}$/.test(String((d.file || {}).phash || '')) ? d.file.phash : '';
  const same = (await db().collection(`societies/${sid}/payments`).where('fileHash', '==', fileHash).limit(ledger.LEDGER_MAX).get()).docs.map((x) => x.data()).filter((x) => rules.LIVE.includes(x.status));
  if (same.length) return other(`the same file is on ${same[0].no}`); // saveSlip says "You already sent this slip", or flags it
  if (inFix(no, await openFixes(sid))) return other('a fix waiting for a second admin names it');
  const path = `societies/${sid}/payments/${no}/${no} ${bp} slip-${Date.now()}${f.ext}`;
  await env.files.upload(path, f.buf, f.type);
  const at = new Date();
  const out = await db().runTransaction(async (tx) => {
    const rec = (await tx.get(payRef(sid, no))).data(), stop = memberStop(rec, bp, slip); // undone, or given a slip, meanwhile
    if (stop) return { stop };
    const note = `The member sent the slip of this payment (${rand(slip.amount)}, paid ${fmtDay(slip.paidOn)}) and said it is the same one`;
    tx.update(payRef(sid, no), { ...slipFields(rec, { file: path, fileHash, phash }, { by: 'the member', at, said: slip }), ...(rec.status === 'to-check' ? { checks: [rec.checks || '', note].filter(Boolean).join('; ') } : {}) });
    log(sid, memberBy(bp), 'Member sent the slip of a recorded payment', `${no} ${bp} ${rand(rec.amount)} (${state(rec)}): slip linked, no new payment`, tx);
    return { rec };
  });
  if (out.stop) {
    if (env.files.remove) await env.files.remove(path).catch(() => {}); // the slip is saved again with its own payment
    return other(out.stop);
  }
  return { result: { payNo: no, linked: true, amount: Number(out.rec.amount), items: out.rec.items || [], status: out.rec.status, paidOn: out.rec.paidOn || '' } };
}

/** "The member says this is not P-0101" (notSame: the recorded payments Pay asked about), for the admins. Only the member's own. */
export async function notSameNote(sid, bp, d) {
  const nos = [...new Set((Array.isArray(d.notSame) ? d.notSame : []).map(String).filter((x) => PAY_NO.test(x)))].slice(0, 5);
  if (!nos.length) return '';
  const own = (await db().getAll(...nos.map((n) => payRef(sid, n)))).filter((s) => s.exists && s.data().bp === bp).map((s) => s.data().no);
  return own.length ? `The member says this is not ${own.join(' or ')}` : '';
}
