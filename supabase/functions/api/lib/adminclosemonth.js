// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.107.0 (WO-13), "Close a month" (Money > Bank and app): a statement can be closed only when it is balanced, and a closed statement cannot
// change without anyone knowing.
//   adminCloseMonth    a super admin (a person) asks to close a saved statement; a different full admin approves (fix kind closeMonth)
//   adminReopenMonth   a super admin asks to open it again, with a reason; a different full admin approves (fix kind reopenMonth). No time limit.
// Never one person, whatever the settings say (alone.js ALONE_NOT.fixes), and never Claude: it can neither ask nor approve.
// The two sides are worked out when it is asked and again inside the approval, by the function the page uses (closestate.js closeFacts), and once more
// after the lock is on: if something was saved in the same second, the close is taken off again and nothing is closed. What a closed month refuses, and
// where that is checked, is in closemonth.js. The nightly check says when its two sides move all the same (nightcheck.js 'closed').
import { onCall, fail, db } from './core.js';
import { log } from './adminauth.js';
import { asSuper, reasonOf } from './adminsuper.js';
import { askFix, registerFix } from './fixes.js';
import { STATEMENT_ID } from './banklines.js';
import { bankNow, gapOn } from './adminbankgap.js';
import { CLOSE, REOPEN, closeFacts, lockNow } from './closestate.js';
import { indexPath, lockPath, movedSides, sidesText, span } from './closemonth.js';
import { same } from './same.js';

/** Closes and re-opens kept on a statement. */
const KEEP = 50;
const recRef = (sid, id) => db().doc(`societies/${sid}/bankStatements/${id}`), ixRef = (sid) => db().doc(indexPath(sid));
const idOf = (v) => { const id = String(v || ''); if (!STATEMENT_ID.test(id)) fail('Unknown statement.'); return id; };
const statement = async (sid, id) => { const r = (await recRef(sid, id).get()).data(); if (!r) fail('That statement is not saved with its lines. Upload it again first.'); return r; };

export const adminCloseMonth = onCall(async (req) => {
  const { sid } = req.data || {}, { admin, society } = await asSuper(req, sid), id = idOf((req.data || {}).id);
  const f = await closeFacts(sid, await bankNow(sid, society), gapOn, id);
  if (f.block) fail(f.block);
  return askFix(sid, admin, { kind: CLOSE, data: { id }, key: id, reason: 'Balanced: each side is R50 or less', summary: `Close ${span(f.rec, true)}: ${sidesText(f.gap.sides)}` });
});

export const adminReopenMonth = onCall(async (req) => {
  const { sid, reason } = req.data || {}, { admin } = await asSuper(req, sid), id = idOf((req.data || {}).id), why = reasonOf(reason);
  const r = await statement(sid, id);
  if (!r.closed) fail('This month is not closed.');
  return askFix(sid, admin, { kind: REOPEN, data: { id }, key: id, reason: why, summary: `Re-open ${span(r, true)}, closed with ${sidesText(r.closed.sides)}` });
});

/** Who asked and who approved, as kept on the statement. A close by one person can never be made, whatever let it get this far. */
function two(admin) {
  const by = String(admin.approvedBy || ''), byEmail = String(admin.approvedByEmail || '').toLowerCase(), asked = String(admin.email || '').toLowerCase();
  if (!by || !byEmail || !asked || byEmail === asked) fail('A different full admin must approve this.');
  return { by, byEmail, askedBy: admin.askedBy || '', askedByEmail: asked, fix: admin.fix || '' };
}
/** Take a statement out of the closed ones, in a save that read r (the statement) and ix (the index). */
function open(tx, sid, r, ix, closes) {
  const list = (ix || {}).list || [], l = list.find((x) => x.id === r.id);
  tx.set(ixRef(sid), { list: list.filter((x) => x.id !== r.id) });
  if (l) tx.delete(db().doc(lockPath(sid, l.lock)));
  tx.update(recRef(sid, r.id), { closed: null, closes });
}

registerFix(CLOSE, {
  label: 'Close a month',
  run: async (sid, admin, society, d) => {
    const id = idOf(d.id), who = two(admin), was = (await recRef(sid, id).get()).data();
    // The server stopped after it was closed, and an admin tapped Run again.
    if (was && was.closed && who.fix && was.closed.fix === who.fix) return { already: true };
    const f = await closeFacts(sid, await bankNow(sid, society), gapOn, id);
    if (f.block) fail(f.block);
    const at = new Date(), { bankMore, appMore } = f.gap.sides, sides = { bankMore, appMore }, lock = `${id}_${crypto.randomUUID()}`;
    await db().runTransaction(async (tx) => {
      const [rs, ix] = await tx.getAll(recRef(sid, id), ixRef(sid)), r = rs.data(), list = (ix.data() || {}).list || [];
      if (!r || r.closed || list.some((x) => x.id === id)) fail('This month is closed already.');
      if (!same(r.keys, f.rec.keys)) fail('This statement was saved again just now. Try again.');
      tx.create(db().doc(lockPath(sid, lock)), { ...f.lock, at });
      tx.set(ixRef(sid), { list: list.concat([{ id, from: r.from, to: r.to, at, lock }]) });
      tx.update(recRef(sid, id), { closed: { ...who, at, sides }, closes: (r.closes || []).concat([{ what: 'closed', ...who, at, sides }]).slice(-KEEP) });
      log(sid, admin, 'Month closed', `${id.replace('_', ' to ')}: ${sidesText(sides)}. ${f.lock.keys.length} bank lines are locked`, tx);
    });
    // Nothing can change it any more. Was something saved between the sums and the lock?
    const now = await bankNow(sid, society), rec = now.recs.find((r) => r.id === id), s = now.list.find((x) => `${x.from}_${x.to}` === id), gap = s && gapOn(now.data, s, rec);
    if (!gap || movedSides(sides, gap.sides) || !same({ ...await lockNow({ rec, gap, data: now.data }), at: 0 }, { ...f.lock, at: 0 })) {
      await db().runTransaction(async (tx) => {
        const [rs, ix] = await tx.getAll(recRef(sid, id), ixRef(sid)), r = rs.data();
        if (!r || !r.closed || r.closed.fix !== who.fix) return;
        open(tx, sid, r, ix.data(), (r.closes || []).slice(0, -1));
        log(sid, admin, 'Month not closed', `${id.replace('_', ' to ')}: something was saved while it was being closed`, tx);
      });
      fail('Something about this month was saved while it was being closed, so it was not closed. Look at the two sides and approve it again.');
    }
    return { id, ...sides };
  },
});

registerFix(REOPEN, {
  label: 'Re-open a month',
  run: async (sid, admin, society, d) => {
    const id = idOf(d.id), who = two(admin), at = new Date();
    return db().runTransaction(async (tx) => {
      const [rs, ix, fx] = await tx.getAll(recRef(sid, id), ixRef(sid), db().doc(`societies/${sid}/fixes/${who.fix}`)), r = rs.data(), last = ((r || {}).closes || []).slice(-1)[0];
      if (!r) fail('Unknown statement.');
      if (!r.closed) { if (last && last.what === 'opened' && who.fix && last.fix === who.fix) return { already: true }; fail('This month is not closed.'); }
      const why = String((fx.data() || {}).reason || '').slice(0, 160);
      open(tx, sid, r, ix.data(), (r.closes || []).concat([{ what: 'opened', ...who, at, why }]).slice(-KEEP));
      log(sid, admin, 'Month re-opened', `${id.replace('_', ' to ')}, closed with ${sidesText(r.closed.sides)}. Why: ${why}`, tx);
      return { id };
    });
  },
});
