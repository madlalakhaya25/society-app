// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.43.0: a super-admin undo for a confirmed payment that paid one or more closed contributions.
// 2.48.0: always sent back to Payments to check; "undo to credit" is gone (it made credit with no money behind it).
// 2.44.0: verified earlier parts allow uncertain payments to be reopened for amount correction.
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { log, withMember, notOwnBp } from './adminauth.js';
import { asSuper, reasonOf } from './adminsuper.js';
import { askFix, registerFix } from './fixes.js';
import { holdBack } from './rules.js';
import { givenBack, undoBlock } from './boost.js';
import { earlyUndoBlock } from './earlyrules.js';
import { inGroup } from './banklines.js'; // 2.101.0: a payment in a joining fees group
import { rand } from './fmt.js'; // 2.56.1: amounts in a fix's summary as on every page ("R2,500")

const payNo = (v) => { if (!/^P-\d{4,6}$/.test(String(v || ''))) fail('Payment not found.'); return String(v); };
const S = (sid) => `societies/${sid}`;

async function closedUndoFacts(sid, no) {
  const pRef = db().doc(`${S(sid)}/payments/${no}`);
  const p = (await pRef.get()).data();
  if (!p) fail('Payment not found.');
  if (p.status !== 'confirmed') fail('Only a confirmed payment can be undone.');
  if (p.joinGroup) fail(inGroup(p, 'undo it')); // 2.101.0
  const calls = (await db().collection(`${S(sid)}/calls`).get()).docs.map((d) => d.data());
  const member = (await db().doc(`${S(sid)}/members/${p.bp}`).get()).data();
  if (!member) fail('Member not found.');
  const paymentDocs = (await db().collection(`${S(sid)}/payments`).where('bp', '==', p.bp).limit(ledger.LEDGER_MAX).get()).docs;
  // 2.68.0: a read of LEDGER_MAX is every row (store.js reads on page by page, or fails itself when it cannot), so no count check here.
  const others = paymentDocs.map((d) => d.data());
  return { pRef, p, calls, member, others };
}

const ONLY_REOPEN = 'Undoing to credit was removed: it made credit with no money behind it. Use "Undo & re-open for correction".';
/** Super admin: preview or ask for a two-admin closed-payment undo; the payment goes back to Payments to check for correction. */
export const adminUndoClosedPayment = onCall(async (req) => {
  const { sid, no, reason, dryRun, reopen = false, partBefore: verifiedBefore = null } = req.data || {};
  const { admin, society } = await asSuper(req, sid);
  if (reopen !== true) fail(ONLY_REOPEN);
  const n = payNo(no);
  const f = await closedUndoFacts(sid, n);
  notOwnBp(admin, f.p.bp, 'an undo of this payment');
  const early = earlyUndoBlock(f.member, n); // 2.55.8: early help kept or given (earlyrules.js)
  if (early) fail(early);
  const u = rules.undoClosedPlan(f.member, f.p, f.calls, society.levy, f.others, verifiedBefore);
  if (u.error && !u.needsParts) fail(u.error);
  const blocked = undoBlock(n, [...((f.p.applied || {}).paid || []), ...(u.closed || []), ...(u.unpay || [])], await givenBack(sid)); // 2.55.1: help to finish gave it back
  if (blocked) fail(blocked);
  const dry = {
    ok: true,
    no: n,
    reopen: !!reopen,
    bp: f.p.bp,
    amount: r2(f.p.amount),
    credit: u.credit,
    closed: u.closed || [],
    owes: u.unpay || [],
    before: u.needsParts ? null : u.before || {},
    needsParts: u.needsParts || [],
    error: u.error || '',
  };
  if (dryRun) return { ok: true, dry };
  if (u.error) fail(u.error);
  const why = reasonOf(reason);
  const earlier = Object.entries(dry.before).map(([id, amount]) => `${id} ${rand(amount)}`).join(', ');
  const r = await askFix(sid, admin, {
    kind: 'undoClosedPayment',
    data: { no: n, reason: why, reopen: !!reopen, partBefore: verifiedBefore || dry.before },
    key: n,
    bp: f.p.bp,
    reason: why,
    summary: `${n} ${f.p.bp} ${rand(dry.amount)} · closed ${dry.closed.join(', ')}; earlier parts ${earlier || 'none'}; credit ${rand(dry.credit)}${reopen ? '; re-open to correct amount' : ''}`,
  });
  return { ...r, dry };
});

registerFix('undoClosedPayment', {
  label: 'Undo a payment that paid closed contributions',
  run: (sid, admin, society, d) => undoClosedPayment(sid, admin, society, d),
});

const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

/** Apply one approved closed-payment undo. Entries are append-only. */
export async function undoClosedPayment(sid, admin, society, { no, reason, reopen = false, partBefore: verifiedBefore = null } = {}) {
  if (reopen !== true) fail(ONLY_REOPEN);
  const n = payNo(no);
  const why = reasonOf(reason);
  const f = await closedUndoFacts(sid, n);
  notOwnBp(admin, f.p.bp, 'an undo of this payment');
  const lRef = ledger.ledgerRef(sid, ledger.undoEntryId(n, ledger.payRound(f.p)));
  const payLedgerRef = ledger.ledgerRef(sid, ledger.payEntryId(n, ledger.payRound(f.p)));
  const given = await givenBack(sid); // 2.55.1 (undoBlock)

  const owes = await withMember(sid, f.p.bp, async (member, tx) => {
    const paidCalls = f.calls.filter((c) => (f.p.applied && (f.p.applied.paid || []).includes(c.id)));
    const [pSnap, ledgerSnap, ...callSnaps] = await Promise.all([
      tx.get(f.pRef),
      tx.get(payLedgerRef),
      ...paidCalls.map((c) => tx.get(db().doc(`${S(sid)}/calls/${c.id}`))),
    ]);
    const p = pSnap.data();
    if (!p || ledger.payRound(p) !== ledger.payRound(f.p)) fail('Another admin just changed this payment. Open it again.');
    if (p.status !== 'confirmed') fail(p.status === 'undone' ? 'Another admin already undid this payment.' : 'Only a confirmed payment can be undone.');
    if (p.joinGroup) fail(inGroup(p, 'undo it'));

    const liveCalls = f.calls.map((c) => {
      const i = paidCalls.findIndex((x) => x.id === c.id);
      const snap = i >= 0 ? callSnaps[i] : null;
      return snap && snap.exists ? { id: c.id, ...snap.data() } : c;
    });
    const early = earlyUndoBlock(member, n); // 2.55.8
    if (early) fail(early);
    const u = rules.undoClosedPlan(member, p, liveCalls, society.levy, f.others, verifiedBefore);
    if (u.error) fail(u.error);
    const blocked = undoBlock(n, [...((p.applied || {}).paid || []), ...(u.closed || []), ...(u.unpay || [])], given);
    if (blocked) fail(blocked);
    const at = new Date();

    member.calls = u.calls;
    member.credit = u.credit;
    if (Object.keys(u.part || {}).length) member.part = u.part; else delete member.part;
    if (Object.keys(u.partBeforeCredit || {}).length) member.partBeforeCredit = u.partBeforeCredit; else delete member.partBeforeCredit;

    for (const id of u.closed || []) {
      const c = liveCalls.find((x) => x.id === id);
      if (!c) continue;
      if (member.status === 'active') {
        const amount = r2(Number(c.amount || society.levy || 0));
        const dueMs = rules.callDue(c);
        member.arrears = {
          ...(member.arrears || {}),
          [id]: {
            amount,
            person: c.person || '',
            openedAt: c.openedAt || null,
            due: dueMs ? new Date(dueMs) : null,
            closedAt: c.closedAt || at,
            undone: n, // 2.55.6: no hold while this payment waits for a check again; if it then does not pay it, one starts (rules.arrearsHold)
          },
        };
      }
    }

    if (u.took) rules.creditNote(member, {
      amount: -u.took,
      reason: `Undone: ${n} (${why})`.slice(0, 120),
      ref: n,
      by: admin.name,
      at,
    });
    for (const [id, amount] of Object.entries(u.backAmount || {})) {
      rules.creditNote(member, {
        amount,
        reason: `${id} owed again: it was paid from credit, now ${n} undone`,
        ref: n,
        by: admin.name,
        at,
      });
    }

    const undone = {
      status: 'undone',
      undoneBy: admin.name,
      undoneByEmail: admin.email,
      undoneAt: at,
      undoneReason: why,
      undoOwes: u.unpay,
      undoClosed: u.closed,
      fixes: [...(Array.isArray(p.fixes) ? p.fixes : [])].concat([{
        what: 'closed-undo',
        reason: why,
        now: 'undone',
        credit: u.credit,
        verifiedPartBefore: u.before || verifiedBefore || null,
        by: admin.name,
        byEmail: admin.email,
        at,
      }]).slice(-20),
    };
    let update = undone;
    if (reopen) {
      const reopened = rules.reopenUndone({ ...p, ...undone }, admin, why, at, { atOnce: true });
      if (reopened.error) fail(reopened.error);
      update = { ...undone, ...reopened.update };
    }
    tx.update(f.pRef, update);
    tx.create(lRef, ledger.undoEntry(p, ledgerSnap.exists ? ledgerSnap.data() : null, {
      reason: why,
      by: admin.name,
      byEmail: admin.email,
      at,
    }));

    const holdsBack = holdBack(member, u.unpay, n, at);
    for (const h of holdsBack) {
      log(sid, admin, 'Support on hold again', `${p.bp}: ${h.callId} owed again after ${n} was undone; on hold since ${rules.saShort(h.since.getTime(), true)}`, tx);
    }
    log(sid, admin, reopen ? 'Payment undone and reopened for correction' : 'Payment undone, including closed contributions',
      `${n} ${p.bp} ${rand(p.amount)}: ${why}. Credit now ${rand(u.credit)}.${u.closed.length ? ` Closed contribution${u.closed.length === 1 ? '' : 's'} kept as owing: ${u.closed.join(', ')}` : ''}${reopen ? '. Payment sent back to Payments to check; amount must be corrected and confirmed by a different admin.' : ''}`, tx);
    return u.unpay;
  });

  return { ok: true, owes, where: reopen ? 'to-check' : 'undone' };
}
