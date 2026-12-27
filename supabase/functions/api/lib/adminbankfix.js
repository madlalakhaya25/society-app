// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.58.0, Bank vs app R2: the fixes made from inside the groups (Money > Bank vs app; the rules are in bankfix.js). Full admins only,
// never Claude (the robot only suggests, adminTieAsk); never for an admin's own membership (notOwnBp); logs keep record numbers and
// amounts only, never the words of a bank line or a park note.
//   adminBankSplit    one bank line for several members: one payment waiting for a check for each member's share, all saved with the
//                     line's tie (how 'split') in one transaction. The shares add up to the line exactly. A different admin confirms
//                     each payment, as for every payment recorded by an admin (adminDecidePayment: never the admin who recorded it).
//   adminBankGroup    up to 4 bank lines of one member: one payment waiting for a check (bp), tied to every line (how 'group'); or the
//                     lines tied to a payment already confirmed (payNo), which a different full admin approves (fix kind tieLines).
//   adminBankPark     a payer not known yet: the line is parked with a note (bankLines.park, admins only), shown as explained.
//   adminBankUnpark   the line goes back to "payer not known" (the note is kept in its history).
//   adminOtherCorrect other money out with no bank line: the wrong amount (Correct to what a bank line shows). 2.92.6 (the owner's
//                     decision of 26 Dec 2026): recorded twice (Reject) is refused; Undo M-… (otherundo.js) is the one way to take
//                     it back, and a reject still waiting is refused when approved (bankfix.js otherFixPlan). Asked by one full admin, made only when a different full admin approves it (fix kind otherCorrect,
//                     made once: fixOnce): a new ledger entry for the difference (ledger.otherFixEntry). The first entry stays.
// A tie or a park never moves money. Restore, a paid date and the bank line keys are the existing calls, opened from the groups
// (adminrestore.js, adminsuper.js adminFixPaidDate, adminbankgap.js adminBankKeys), with their own rules.
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log, notOwnBp, takeNos } from './adminauth.js';
import { askFix, registerFix, fixOnce, fixReason } from './fixes.js';
import { preparePayment } from './adminpay.js';
import { depositId, rands, cents, STATEMENT_ID, handTied, HAND_TIED } from './banklines.js';
import { gapFor, checkTies, cleanTies, askTies } from './adminbankgap.js';
import * as bf from './bankfix.js';
import * as codes from './codes.js';
import * as rules from './rules.js';
import { isSlip, sameAmount, slipFits } from './slipmatch.js'; // 2.102.0
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")

const S = (sid) => `societies/${sid}`;
const short = (k) => String(k).slice(0, 7);
export const KIND = 'otherCorrect';
export const LABEL = 'Correct money out that is not in the bank';
const lineRef = (sid, key) => db().doc(`${S(sid)}/bankLines/${key}`);
const tieRef = (sid, key) => db().doc(`${S(sid)}/statementLines/${key}`);
const payRef = (sid, no) => db().doc(`${S(sid)}/payments/${no}`);

/** A saved bank line by its key (bankLines), or fail. */
async function savedLine(sid, key) {
  if (!bf.isLineKey(key)) fail('Unknown bank line.');
  const l = (await lineRef(sid, key).get()).data();
  if (!l) fail('This bank line is not saved. Upload the statement in Bank vs app first.');
  return { ...l, key };
}

/**
 * The records that say whether a line is free: its tie, the deposits recorded from it (its old id, and any that carry its key: a
 * query cannot run inside a transaction, so those are found first) and the status of their payments. Read inside tx when given.
 */
async function lineRecords(sid, line) {
  const old = await depositId(line);
  const byKey = (await db().collection(`${S(sid)}/deposits`).where('lineKey', '==', line.key).limit(20).get()).docs.map((d) => d.ref.path);
  const paths = [...new Set([...(old ? [`${S(sid)}/deposits/${old}`] : []), ...byKey])];
  return { refs: paths.map((p) => db().doc(p)) };
}
async function busyNow(sid, tx, line, recs) {
  const [tie, saved, ...deps] = await tx.getAll(tieRef(sid, line.key), db().doc(`societies/${sid}/bankLines/${line.key}`), ...recs.refs);
  const t = tie && tie.exists ? tie.data() : null, ds = deps.filter((d) => d && d.exists).map((d) => d.data());
  const nos = [...new Set([...((t && t.payNos) || []), ...ds.flatMap((d) => [d.payNo, ...(d.alsoPays || [])])].filter(Boolean))];
  const ps = nos.length ? await tx.getAll(...nos.map((n) => payRef(sid, n))) : [];
  const status = new Map(ps.map((p, i) => [nos[i], p && p.exists ? p.data().status : '']));
  return bf.lineBusy({ tie: t, deposits: ds, status, line: saved && saved.exists ? saved.data() : null });
}
/** Fail when the line is not free (checked again inside the transaction that saves). */
async function mustBeFree(sid, line) {
  const recs = await lineRecords(sid, line);
  const why = await db().runTransaction((tx) => busyNow(sid, tx, line, recs));
  if (why) fail(why);
  return recs;
}

/* ---------------- one line, several members ---------------- */

export const adminBankSplit = onCall(async (req) => {
  const { sid, key, parts, allowDup } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const line = await savedLine(sid, key);
  const c = bf.cleanSplit(line, parts);
  if (c.error) fail(c.error);
  for (const p of c.parts) notOwnBp(admin, p.bp, 'a payment from this bank line', 'record');
  const recs = await mustBeFree(sid, line);
  const n = c.parts.length;
  // Each member's payment, checked as every recorded payment is (what they owe, possible doubles): nothing saved yet. The bank line's
  // words are not put on the payments: a member can read their own payment, and the line may name the person who paid for the others.
  const preps = [];
  for (const p of c.parts) {
    preps.push(await preparePayment(sid, admin, society, { bp: p.bp, amount: p.amount, paidOn: line.d, method: 'Bank deposit', from: `Bank statement: one line for ${n} members`,
      source: 'statement', note: `Recorded by ${admin.name} from one bank line of ${rands(cents(line.in))} split across ${n} members.`, allowDup: allowDup === true }));
  }
  const nos = await db().runTransaction(async (tx) => {
    const why = await busyNow(sid, tx, line, recs);
    if (why) fail(why);
    const t = await takeNos(tx, sid, 'nextPay', 'P-', n, (no) => payRef(sid, no));
    t.save();
    preps.forEach((x, i) => tx.create(payRef(sid, t.nos[i]), { ...x.row(t.nos[i], ''), lineKeys: [line.key] })); // 2.59.0: the payer memory learns when it is confirmed
    tx.set(tieRef(sid, line.key), { key: line.key, d: line.d, desc: line.desc, amount: Number(line.in), payNos: t.nos, shares: Object.fromEntries(t.nos.map((no, i) => [no, preps[i].amt])),
      bp: '', how: 'split', note: `Split across ${n} members by ${admin.name}`.slice(0, 160), by: admin.name, byEmail: admin.email, at: new Date() });
    log(sid, admin, 'Split a bank line across members', `Line ${short(line.key)} (${rands(cents(line.in))}): ${t.nos.map((no, i) => `${no} ${preps[i].member.bp} ${rands(cents(preps[i].amt))}`).join(', ')}. Each waits for a different admin to confirm it`, tx);
    return t.nos;
  });
  for (const [i, x] of preps.entries()) if (x.anyway) await log(sid, admin, 'Saved a possible duplicate', `${nos[i]} ${x.member.bp} ${rand(x.amt)}: ${x.warn}`.slice(0, 500));
  return { ok: true, payNos: nos, parts: preps.map((x, i) => ({ no: nos[i], bp: x.member.bp, amount: x.amt, items: x.its, ...(x.held ? { held: x.held.pairs } : {}) })) };
});

/* ---------------- several lines, one payment ---------------- */

export const adminBankGroup = onCall(async (req) => {
  const { sid, keys, bp, items, allowDup, payNo, reason } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const ks = [...new Set(Array.isArray(keys) ? keys.map(String) : [])];
  if (ks.length < 2 || ks.length > bf.MAX_GROUP) fail(`Choose 2 to ${bf.MAX_GROUP} bank lines for one payment.`);
  const lines = [];
  for (const k of ks) lines.push(await savedLine(sid, k));
  // A payment already confirmed: the lines are tied to it when a different full admin approves (tieLines), as Tie the ticked ones.
  if (payNo) {
    const no = String(payNo);
    const p = /^P-\d{4,6}$/.test(no) ? (await payRef(sid, no).get()).data() : null;
    if (!p) fail('Payment not found.');
    if (p.status !== 'confirmed') fail(`${no} is not confirmed. Confirm it first in To do, or record one payment from these lines instead.`);
    const c = bf.cleanGroup(lines, p.amount);
    if (c.error) fail(c.error);
    notOwnBp(admin, p.bp, 'bank lines for it', 'tie');
    const t = cleanTies([{ keys: ks, payNos: [no] }]);
    if (t.error) fail(t.error);
    const { ok, refused } = await checkTies(sid, t.ties);
    return askTies(sid, admin, ok, refused, reason || `Bank vs app: ${ks.length} bank lines are one payment`);
  }
  const c = bf.cleanGroup(lines);
  if (c.error) fail(c.error);
  const B = codes.normBp(bp || '');
  if (!/^BP-\d{4,6}$/.test(B)) fail('Type the BP number of the member who paid.');
  notOwnBp(admin, B, 'a payment from these bank lines', 'record');
  const recs = [];
  for (const l of c.lines) recs.push(await mustBeFree(sid, l));
  const x = await preparePayment(sid, admin, society, { bp: B, items, amount: c.total / 100, paidOn: c.d, method: 'Bank deposit', from: `Bank statement: ${c.lines.length} lines for one payment`,
    source: 'statement', note: `Recorded by ${admin.name} from ${c.lines.length} bank lines (${c.lines.map((l) => `${rands(cents(l.in))} on ${l.d}`).join(', ')}): one payment paid in parts.`, allowDup: allowDup === true });
  const no = await db().runTransaction(async (tx) => {
    for (const [i, l] of c.lines.entries()) { const why = await busyNow(sid, tx, l, recs[i]); if (why) fail(why); }
    const t = await takeNos(tx, sid, 'nextPay', 'P-', 1, (n) => payRef(sid, n));
    t.save();
    const n = t.nos[0];
    tx.create(payRef(sid, n), { ...x.row(n, ''), lineKeys: c.lines.map((l) => l.key) }); // 2.59.0: the payer memory learns when it is confirmed
    for (const l of c.lines) {
      tx.set(tieRef(sid, l.key), { key: l.key, d: l.d, desc: l.desc, amount: Number(l.in), payNos: [n], bp: x.member.bp, how: 'group', group: c.lines.map((y) => y.key),
        note: `One payment from ${c.lines.length} bank lines, by ${admin.name}`.slice(0, 160), by: admin.name, byEmail: admin.email, at: new Date() });
    }
    log(sid, admin, 'Recorded one payment from several bank lines', `${n} ${x.member.bp} ${rands(c.total)} from ${c.lines.length} lines (${c.lines.map((l) => short(l.key)).join(', ')}). It waits for a different admin to confirm it`, tx);
    return n;
  });
  if (x.anyway) await log(sid, admin, 'Saved a possible duplicate', `${no} ${x.member.bp} ${rand(x.amt)}: ${x.warn}`.slice(0, 500));
  return { ok: true, payNo: no, bp: x.member.bp, amount: x.amt, items: x.its, ...(x.held ? { held: x.held.pairs } : {}) };
});

/* ---------------- park an unknown payer ---------------- */

export const adminBankPark = onCall(async (req) => {
  const { sid, key, note, who, asked } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const line = await savedLine(sid, key);
  if (!(cents(line.in) > 0)) fail('Only money that came in is parked.');
  const c = bf.cleanPark({ note, who, asked });
  if (c.error) fail(c.error);
  const recs = await lineRecords(sid, line);
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(lineRef(sid, key))).data() || {};
    if (cur.park) fail('This bank line is already parked.');
    if (handTied(cur)) fail(HAND_TIED); // 2.85.0: it is money added by hand
    const why = await busyNow(sid, tx, line, recs);
    if (why) fail(why);
    tx.update(lineRef(sid, key), { park: { ...c.park, by: admin.name, byEmail: admin.email, at: new Date() } });
    // Numbers only: the note may name a person.
    log(sid, admin, 'Parked a bank line', `Line ${short(key)} (${rands(cents(line.in))}): payer not known yet. No member chosen; no money moved`, tx);
  });
  return { ok: true };
});

export const adminBankUnpark = onCall(async (req) => {
  const { sid, key } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const line = await savedLine(sid, key);
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(lineRef(sid, key))).data() || {};
    if (!cur.park) fail('This bank line is not parked.');
    tx.update(lineRef(sid, key), { park: null, parkedBefore: (Array.isArray(cur.parkedBefore) ? cur.parkedBefore : []).concat([{ ...cur.park, unparkedBy: admin.name, unparkedAt: new Date() }]).slice(-10) });
    log(sid, admin, 'Unparked a bank line', `Line ${short(key)} (${rands(cents(line.in))}): back with "payer not known"`, tx);
  });
  return { ok: true };
});

/**
 * 2.102.0, "It is P-0105" when an admin records a bank line whose money a member sent already, still waiting for a check (adminpay.js asks).
 * Nothing is recorded: the payment is marked as seen on the statement, and the line waits with it. Once a different admin confirms the
 * payment, the line is offered to tie to it, as every likely tie (two admins). { key, no } -> { ok }.
 */
export const adminLineIsPayment = onCall(async (req) => {
  const { sid, key, no } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Payment not found.');
  const line = await savedLine(sid, key), recs = await mustBeFree(sid, line);
  await db().runTransaction(async (tx) => {
    const p = (await tx.get(payRef(sid, no))).data(), as = { amount: Number(line.in), paidOn: line.d, from: line.desc };
    if (!p) fail('Payment not found.');
    notOwnBp(admin, p.bp, 'a bank line for it', 'choose');
    if (p.status !== 'to-check' || !isSlip(p)) fail(`${no} is not a slip waiting for a check any more. Open the statement again.`);
    if (!sameAmount(as, p) || !(slipFits(as, p) || rules.possibleDoubles({ bp: p.bp, amount: p.amount, paidOn: line.d }, [p]).length)) fail(`${no} is ${rand(p.amount)}, paid ${p.paidOn}. This line is ${rand(line.in)} on ${line.d}, so it is not the same money.`);
    const why = await busyNow(sid, tx, line, recs);
    if (why) fail(why);
    if (!p.seenOnStatement) tx.update(payRef(sid, no), { seenOnStatement: { at: new Date(), from: line.d, to: line.d, by: admin.name } });
    tx.update(lineRef(sid, line.key), { suggest: { keys: [line.key], payNos: [no], by: admin.name, from: 'admin', why: 'An admin said so instead of recording the line again', at: new Date() } });
    log(sid, admin, 'Bank line of a payment that waits', `Line ${short(line.key)} (${rands(cents(line.in))}) is ${no} ${p.bp}, sent by the member: nothing recorded, ${no} waits for its check`, tx);
  });
  return { ok: true };
});

/* ---------------- money out in the ledger, not in the bank ---------------- */

/**
 * Everything a correction of other money out is checked against, now: the record and its corrections so far, and the statement's gap:
 * the entry must be in "Money out in the app, not in the bank" (no bank line has its money), and for Correct the bank line must be a
 * money-out line of the same statement that nothing in the ledger has yet. Returns { o, plan, line }.
 */
async function outFacts(sid, { no, how, amount, key, st }) {
  if (!/^M-\d{4,6}$/.test(String(no || ''))) fail('Unknown entry.');
  if (!STATEMENT_ID.test(String(st || ''))) fail('Unknown statement.');
  const o = (await db().doc(`${S(sid)}/others/${no}`).get()).data();
  if (!o) fail('Entry not found.');
  const mine = await ledger.allData(db().collection(`${S(sid)}/ledger`).where('ref', '==', String(no)), 'id', 'ledger entries');
  const fx = ledger.otherFixes(mine).get(String(no)) || null;
  const r = await gapFor(sid, String(st));
  const g = r.gap;
  if (!g || g.id !== st) fail('Unknown statement.');
  const rows = (id) => (g.groups.find((x) => x.id === id) || { rows: [] }).rows;
  if (!rows('outApp').some((row) => (row.ids || []).includes(ledger.otherEntryId(no)))) fail(`${no} is not in "Money out in the app, not in the bank" for this statement, so it is not corrected here.`);
  let line = null;
  if (how === 'correct') {
    line = bf.isLineKey(key) ? r.byKey.get(String(key)) || null : null;
    if (!line || !rows('outBank').some((row) => row.keys.includes(line.key) && !row.fee)) fail('Choose a money-out bank line of this statement that is not in the ledger yet.');
  }
  const plan = bf.otherFixPlan(o, fx, { how, amount, line });
  if (plan.error) fail(plan.error);
  return { o, plan, line };
}

export const adminOtherCorrect = onCall(async (req) => {
  const { sid, no, how, amount, key, st, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const why = fixReason(reason);
  const f = await outFacts(sid, { no, how, amount, key, st });
  return askFix(sid, admin, { kind: KIND, data: { no: String(no), how: f.plan.how, amount: f.plan.now / 100, key: f.plan.line, st: String(st), n: f.plan.n, reason: why }, key: String(no),
    summary: bf.otherFixWords(no, f.plan, f.line ? f.line.d : ''), reason });
});

/** Approved by a different full admin (fixes.js): checked again, then the new entry, once. */
registerFix(KIND, {
  label: LABEL,
  run: async (sid, admin, society, d) => {
    const f = await outFacts(sid, d || {});
    if (f.plan.n !== Number(d.n)) fail(`${d.no} was corrected again meanwhile. Turn this down and ask again.`);
    const why = String(d.reason || '').slice(0, 160);
    const oRef = db().doc(`${S(sid)}/others/${d.no}`), at = new Date();
    const e = ledger.otherFixEntry(f.o, { n: f.plan.n, change: f.plan.change / 100, now: f.plan.now / 100, was: f.plan.was / 100, how: f.plan.how, line: f.plan.line, reason: why,
      by: admin.name, byEmail: admin.email, at });
    await db().runTransaction(async (tx) => {
      const cur = (await tx.get(oRef)).data();
      if (!cur || cur.status !== 'confirmed' || ledger.cents(cur.amount) !== ledger.cents(f.o.amount)) fail('Another admin just changed this entry. Open it again.');
      fixOnce(tx, sid, admin);
      tx.create(ledger.ledgerRef(sid, e.id), e); // fails if this correction was made already: never twice
      tx.update(oRef, { amountNow: f.plan.now / 100, ...(f.plan.line ? { bankLine: f.plan.line } : {}),
        fixes: (Array.isArray(cur.fixes) ? cur.fixes : []).concat([{ what: f.plan.how === 'reject' ? 'recorded twice' : 'amount', was: f.plan.was / 100, now: f.plan.now / 100, entry: e.id, by: admin.name, at }]).slice(-20) });
      log(sid, admin, 'Corrected money out', `${bf.otherFixWords(d.no, f.plan, f.line ? f.line.d : '')} (${e.id})`, tx);
    });
    return { no: d.no, entry: e.id, was: f.plan.was / 100, now: f.plan.now / 100 };
  },
});
