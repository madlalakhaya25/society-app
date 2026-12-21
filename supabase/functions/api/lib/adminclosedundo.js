// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.43.0: a super-admin undo for a confirmed payment that paid one or more closed contributions.
// The money is taken out of the ledger and the payment is marked undone; closed contributions
// become arrears again and their payment share is returned to member credit.
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { log, withMember, notOwnBp } from './adminauth.js';
import { asSuper, reasonOf } from './adminsuper.js';
import { askFix, registerFix } from './fixes.js';
import { holdBack } from './rules.js';

const payNo = (v) => { if (!/^P-\d{4,6}$/.test(String(v || ''))) fail('Payment not found.'); return String(v); };
const S = (sid) => `societies/${sid}`;

async function closedUndoFacts(sid, no) {
  const pRef = db().doc(`${S(sid)}/payments/${no}`);
  const p = (await pRef.get()).data();
  if (!p) fail('Payment not found.');
  if (p.status !== 'confirmed') fail('Only a confirmed payment can be undone.');
  const calls = (await db().collection(`${S(sid)}/calls`).get()).docs.map((d) => d.data());
  const member = (await db().doc(`${S(sid)}/members/${p.bp}`).get()).data();
  if (!member) fail('Member not found.');
  return { pRef, p, calls, member };
}

/** Super admin: preview or ask for a two-admin closed-payment undo. */
export const adminUndoClosedPayment = onCall(async (req) => {
  const { sid, no, reason, dryRun } = req.data || {};
  const { admin, society } = await asSuper(req, sid);
  const n = payNo(no);
  const f = await closedUndoFacts(sid, n);
  notOwnBp(admin, f.p.bp, 'an undo of this payment');
  const u = rules.undoClosedPlan(f.member, f.p, f.calls, society.levy, null);
  if (u.error) fail(u.error);
  const dry = {
    ok: true,
    no: n,
    bp: f.p.bp,
    amount: r2(f.p.amount),
    credit: u.credit,
    returned: r2(Object.values(u.returnedClosed || {}).reduce((sum, n) => sum + n, 0)),
    closed: u.closed || [],
    owes: u.unpay || [],
  };
  if (dryRun) return { ok: true, dry };
  const why = reasonOf(reason);
  const r = await askFix(sid, admin, {
    kind: 'undoClosedPayment',
    data: { no: n, reason: why },
    key: n,
    bp: f.p.bp,
    reason: why,
    summary: `${n} ${f.p.bp} R${dry.amount} · closed contribution${dry.closed.length === 1 ? '' : 's'} ${dry.closed.join(', ')} returned to credit R${dry.returned}; credit becomes R${dry.credit}`,
  });
  return { ...r, dry };
});

registerFix('undoClosedPayment', {
  label: 'Undo a payment that paid closed contributions',
  run: (sid, admin, society, d) => undoClosedPayment(sid, admin, society, d),
});

const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

/** Apply one approved closed-payment undo. Entries are append-only. */
export async function undoClosedPayment(sid, admin, society, { no, reason } = {}) {
  const n = payNo(no);
  const why = reasonOf(reason);
  const f = await closedUndoFacts(sid, n);
  notOwnBp(admin, f.p.bp, 'an undo of this payment');
  const lRef = ledger.ledgerRef(sid, ledger.undoEntryId(n, ledger.payRound(f.p)));
  const payLedgerRef = ledger.ledgerRef(sid, ledger.payEntryId(n, ledger.payRound(f.p)));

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

    const liveCalls = f.calls.map((c) => {
      const i = paidCalls.findIndex((x) => x.id === c.id);
      const snap = i >= 0 ? callSnaps[i] : null;
      return snap && snap.exists ? { id: c.id, ...snap.data() } : c;
    });
    const u = rules.undoClosedPlan(member, p, liveCalls, society.levy, null);
    if (u.error) fail(u.error);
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
    for (const [id, amount] of Object.entries(u.returnedClosed || {})) {
      rules.creditNote(member, {
        amount,
        reason: `${id} returned to credit: ${n} undone`,
        ref: n,
        by: admin.name,
        at,
      });
    }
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
        returnedClosed: u.returnedClosed,
        by: admin.name,
        byEmail: admin.email,
        at,
      }]).slice(-20),
    };
    tx.update(f.pRef, undone);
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
    log(sid, admin, 'Payment undone, including closed contributions', `${n} ${p.bp} R${p.amount}: ${why}. Returned R${r2(Object.values(u.returnedClosed || {}).reduce((sum, v) => sum + v, 0))} to credit; credit now R${u.credit}.${u.closed.length ? ` Closed contribution${u.closed.length === 1 ? '' : 's'} kept as owing: ${u.closed.join(', ')}` : ''}`, tx);
    return u.unpay;
  });

  return { ok: true, owes, where: 'undone' };
}
