// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.77.0: what the app only learns from a decided payment, done after the admin has the answer. Confirming used to wait for it: the
// payer register (2.27.2, "who pays for whom") and the payer memory (2.59.0) read and save up to a dozen things that change no money.
//   learnQueue/{P-0001}   { no, key, by, byEmail, at }: written in the same transaction as the decision (adminDecidePayment) and
//                         deleted once the learning is finished. One still there means it was missed.
// learnNow runs after the answer (core.js afterAnswer). When it fails, the failure is kept as a fault ("after:learn") and the note
// stays; nightLearn, in the nightly run, does what was missed. Both read the payment again first and follow what it says then, and
// both may run twice for one payment without harm. Nothing here changes a payment, a member, a hold or the ledger. Browsers cannot
// read the notes (reads.js).
import { db, env } from './core.js';
import * as rules from './rules.js';
import { learnPayer, unlearnPayer, learnMemory } from './adminpayers.js';
import { recordFault } from './errlog.js';

const noteRef = (sid, no) => db().doc(`societies/${sid}/learnQueue/${no}`);
/** A note younger than this may still be at work after its answer: the nightly run leaves it for the next night. */
export const NIGHT_AFTER_MS = 10 * 60e3;
const NIGHT_MOST = 200;

/** In the decision's own transaction: this payment has something to teach. key tells one decision from the next on the same payment. */
export function queueLearn(tx, sid, no, admin) {
  tx.set(noteRef(sid, no), { no, key: crypto.randomUUID(), by: admin.name || '', byEmail: admin.email || '', at: new Date() });
}

/** Learn from one payment as it is now: confirmed teaches; rejected or undone takes back what came only from it. */
async function learnFrom(sid, note) {
  const read = async () => (await db().doc(`societies/${sid}/payments/${note.no}`).get()).data() || {};
  const by = { name: note.by, email: note.byEmail };
  const p = await read();
  if (p.status === 'confirmed') {
    await learnPayer(sid, p);
    await learnMemory(sid, p);
    if ((await read()).status === 'confirmed') return;
    await unlearnPayer(sid, by, note.no, 'was undone'); // undone while this was learning: the undo had nothing to take back yet
  } else await unlearnPayer(sid, by, note.no, p.status === 'rejected' ? 'was rejected' : 'was undone');
}

/** Learn, then delete the note, unless a newer decision on the same payment has written its own. Throws when it could not. */
async function finish(sid, note) {
  await learnFrom(sid, note);
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(noteRef(sid, note.no))).data();
    if (cur && cur.key === note.key) tx.delete(noteRef(sid, note.no));
  });
}

/** After the answer. Never throws: a failure is kept as a fault and the note stays for the night. */
export async function learnNow(sid, no) {
  const t0 = Date.now();
  try {
    const note = (await noteRef(sid, no).get()).data();
    if (note) await finish(sid, note);
  } catch (e) { console.error('after:learn', sid, no, e && e.message); await recordFault(sid, 'after:learn', e, Date.now() - t0); }
}

/**
 * Every night (daily.js): what was missed. One that fails does not stop the others; the first failure is thrown at the end, so the
 * nightly run keeps one fault, and the note waits for the next night. Returns the payments done.
 */
export async function nightLearn(sid, now = Date.now()) {
  const notes = (await db().collection(`societies/${sid}/learnQueue`).limit(NIGHT_MOST).get()).docs.map((d) => d.data())
    .filter((n) => n && n.no && now - rules.toMs(n.at) >= NIGHT_AFTER_MS);
  const done = [];
  let failed = null;
  for (const n of notes) { try { await finish(sid, n); done.push(n.no); } catch (e) { failed = failed || e; } }
  if (done.length) {
    await env.db.collection(`societies/${sid}/log`).add({ at: new Date(now), admin: 'System', email: '', action: 'Payer learning caught up',
      details: `${done.slice(0, 40).join(', ')}${done.length > 40 ? ` and ${done.length - 40} more` : ''}: who paid was learned tonight, not when the payment was decided. No money changed` });
  }
  if (failed) throw failed;
  return done;
}
