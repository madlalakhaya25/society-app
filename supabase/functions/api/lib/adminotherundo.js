// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.1, undo confirmed other money (the rules are in otherundo.js). adminOtherUndo: a full admin (a person) asks, with a reason;
// nothing changes. A different full admin approves it in To do > Needs your approval (fixes.js adminFixDecide, kind undoOther), or a super
// admin alone while "Super admin confirms alone" is on (alone.js: undoOther is not one of the kinds that always keep two people). Only
// then, in one save: the record is read again and must still be confirmed and not corrected, its ledger entry is read again, the record
// becomes undone (by, at, reason; never deleted), and a new entry takes the money back out (ledger.otherUndoEntry). Claude (the robot)
// can never ask (asAdmin and askFix refuse it), approve (adminFixDecide refuses it) or make it (run refuses it too).
// 2.91.1, the review of #356: money out matched to saved money-out bank lines by amount and date is said on the ask box (dry: true)
// and on the approval row; the sum of several lines is refused (otherundo.js bankTie, bankNote, bankBlock). The lines are read again
// when it is approved: if they changed since the ask, it is refused so the approver never approves lines they were not shown.
import { onCall, fail, db } from './core.js';
import { asAdmin, log } from './adminauth.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as mo from './moneyout.js';
import { otherOut } from './adminmoneyout.js';
import { askFix, registerFix, fixOnce } from './fixes.js';
import { aloneMark, ALONE_WORDS } from './alone.js';
import { rand } from './fmt.js';
import { KIND, LABEL, undoWhyOf, undoOtherBlock, undoSummary, bankTie, bankNote, bankBlock } from './otherundo.js';

const S = (sid) => `societies/${sid}`;
const mNo = (v) => { if (!/^M-\d{4,6}$/.test(String(v || ''))) fail('Unknown entry.'); return String(v); };
const whyOf = (v) => { const w = undoWhyOf(v); if (w.error) fail(w.error); return w.why; };

/** The saved money-out bank lines this record explains now (money out only: money in is never matched to a line this way). */
export async function bankTieNow(sid, o) {
  if (!o || o.dir !== 'out') return { keys: [], lines: [], group: false };
  const col = (c) => db().collection(`${S(sid)}/${c}`);
  const [lines, others, requests] = await Promise.all([ledger.allData(col('bankOut'), 'key', 'money-out bank lines'), otherOut(sid),
    ledger.allData(col('requests'), 'no', 'requests')]);
  return bankTie(o.no, mo.inLedger(lines, { others, payouts: mo.payoutsOf(requests) }), new Map(lines.map((l) => [l.key, l])));
}

/** 2.117.0: the saved bank line this other money in is matched to (othermatch.js), or ''. t: a transaction, or null. */
async function matchedLine(sid, no, t = null) {
  const r = db().doc(`${S(sid)}/private/handTies`), x = (await (t ? t.get(r) : r.get())).data();
  return (((x || {}).ties || {})[ledger.otherEntryId(no)] || {}).key || '';
}
const MATCHED = (no) => `${no} is matched to its bank line. A super admin takes the match off first (Undo ${no} in the Money ledger), then it can be undone.`;

/**
 * Full admins (people): ask a second admin to undo confirmed other money. Returns askFix's answer ({ ok, waiting, no, note }).
 * 2.117.0: matched to its bank line: the match is taken off first (dry says so: matched, the line's key).
 * dry: true only checks and returns { ok, dry, bank } (bank: the bank lines it explains, said in the ask box, or ''); nothing is kept.
 */
export const adminOtherUndo = onCall(async (req) => {
  const { sid, no, reason, dry } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const n = mNo(no), why = dry ? '' : whyOf(reason);
  const [os, es] = await Promise.all([db().doc(`${S(sid)}/others/${n}`).get(), ledger.ledgerRef(sid, ledger.otherEntryId(n)).get()]);
  const o = os.data();
  const block = undoOtherBlock(o, es.exists ? es.data() : null);
  if (block) fail(block);
  const matched = await matchedLine(sid, n);
  if (matched && dry) return { ok: true, dry: true, bank: '', matched };
  if (matched) fail(MATCHED(n));
  const tie = await bankTieNow(sid, o), stop = bankBlock(n, tie, rand);
  if (stop) fail(stop);
  const bank = bankNote(tie, rand);
  if (dry) return { ok: true, dry: true, bank };
  return askFix(sid, admin, { kind: KIND, data: { no: n, reason: why, lines: tie.keys }, key: n, summary: undoSummary(o, rand, bank), reason: why });
});

/** Approved (fixes.js): everything checked again in the one save that makes it, once (fixOnce). */
async function undoOther(sid, who, society, d) {
  if (!who || who.robot || who.via) fail('Claude (the robot) cannot do this. A person must do it in the app.');
  const n = mNo(d && d.no), why = whyOf(d && d.reason);
  const oRef = db().doc(`${S(sid)}/others/${n}`), eRef = ledger.ledgerRef(sid, ledger.otherEntryId(n));
  const uRef = ledger.ledgerRef(sid, ledger.otherUndoEntryId(n)), fRef = ledger.ledgerRef(sid, ledger.otherFixEntryId(n, 1));
  // The bank lines, read just before (a list cannot be read inside the save): the same as the approver was shown, or refused.
  const tie = await bankTieNow(sid, (await oRef.get()).data()), stop = bankBlock(n, tie, rand);
  if (stop) fail(stop);
  const shown = Array.isArray(d.lines) ? [...d.lines].sort() : [];
  if (tie.keys.join('|') !== shown.join('|')) fail(`The bank lines ${n} explains changed since this was asked${tie.lines.length ? ` (${bankNote(tie, rand)})` : ''}. Turn this down and ask again, so the approver sees them.`);
  return db().runTransaction(async (tx) => {
    const [os, es, us, fs] = await Promise.all([tx.get(oRef), tx.get(eRef), tx.get(uRef), tx.get(fRef)]);
    const o = os.data();
    const block = undoOtherBlock(o, es.exists ? es.data() : null);
    if (block) fail(block);
    // A correction made in Bank and fixes meanwhile (its first entry), or this undo made already: never twice.
    if (fs.exists) fail(`${n} was corrected in Bank and app. Put it right there, so its bank line and its corrections stay together.`);
    if (us.exists) fail(`${n} was already undone.`);
    if (await matchedLine(sid, n, tx)) fail(MATCHED(n)); // 2.117.0
    fixOnce(tx, sid, who);
    const at = new Date(), byEmail = who.approvedByEmail || who.email;
    // 2.89.0: kept as alone only when a super admin approved their own ask while the setting is on (a rule was really lifted).
    const alone = who.approverAlone && rules.sameAdmin(who.email, who.approvedByEmail) ? aloneMark({ name: who.approvedBy, email: who.approvedByEmail }, at) : null;
    tx.update(oRef, { status: 'undone', undoneBy: who.name, undoneByEmail: who.email, undoneApprovedBy: who.approvedBy || '', undoneApprovedByEmail: who.approvedByEmail || '',
      undoneAt: at, undoneReason: why, undoneFix: who.fix || '', ...(alone ? { undoneAlone: alone } : {}) });
    tx.create(uRef, ledger.otherUndoEntry(o, es.data(), { reason: why, by: who.name, byEmail, at }));
    log(sid, who, o.dir === 'in' ? 'Undid money in' : 'Undid money out', `${n} ${rand(o.amount)}: ${why}${alone ? ` · ${ALONE_WORDS}` : ''}`, tx);
    return { no: n, amount: ledger.cents(o.amount), dir: o.dir, entry: ledger.otherUndoEntryId(n) };
  });
}

registerFix(KIND, { label: LABEL, run: undoOther });
