// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The payer register (2.26.0): who pays for which member, filled by the robot and confirmed by an admin (payers.js has the rules).
//   payers/{PY-0001}       a payer: how the bank or the slip shows them (bank, last digits of the account when known, names,
//                          references) and pays: [BP numbers], each link with where it came from and who confirmed it when
//   payerLinks/{pl…}       a suggestion "this payer pays for BP-…" (from the backfill, or the bank line or slip of a payment an admin
//                          has just confirmed), until one full admin confirms or rejects it (To do > Payer links to confirm).
//                          2.27.2: only ever from CONFIRMED payments, for the member each was confirmed for (never while a payment
//                          waits for a check, never from the BP number in the reference); withdrawn when that payment is undone
// The robot only suggests: it may read the register and send a suggestion (adminPayers, adminPayerSuggest). It can never confirm or
// reject a link, add, edit or remove one, or run the backfill. Nothing here changes a payment, a hold or a member. Admins only:
// browsers cannot read these collections (reads.js), and members never see them.
import { onCall, fail, db, HttpsError } from './core.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as codes from './codes.js';
import { asAdmin, log, nextNo } from './adminauth.js';
import { lineFacts, slipFacts, payerCheck, identity, linkKey, canRecognise, matchPayers, backfillPlan, norm, payerLabel, BANKS } from './payers.js';

/** Who made a suggestion the backfill or the record check made (not a person, never an email that can sign in). */
/** Marks a suggestion the app's own matching made (kept apart: only actions Claude may use say robot: true, robot.test.mjs). */
const BY_ROBOT = Object.freeze({ robot: true });
export const PAYER_ROBOT = { name: 'Robot (payer check)', email: '' };
const SID_COL = (sid, c) => db().collection(`societies/${sid}/${c}`);
const KINDS = ['statement', 'slip', 'admin'];
const MAX_NAMES = 6, MAX_REFS = 8;
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const bpOk = (bp) => /^BP-\d{4}$/.test(String(bp || ''));

/** The register (payers not removed). */
export async function loadPayers(sid) {
  return (await SID_COL(sid, 'payers').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data()).filter((p) => p && !p.removed);
}

/** What the register says about a bank line or a slip, for the payment recorded for bp (payers.payerCheck). Never fails the caller. */
export async function registerCheck(sid, facts, bp) {
  try { return payerCheck(facts, await loadPayers(sid), bp); } catch { return null; }
}

/** The facts the admin or the robot typed for a payer: { bank, last4, name, ref }, checked. */
function cleanPayer(p) {
  const x = p && typeof p === 'object' ? p : {};
  const bank = clean(x.bank, 30), last4 = String(x.last4 == null ? '' : x.last4).replace(/\s/g, '');
  if (bank && !BANKS.some(([b]) => b === bank)) fail(`Unknown bank "${bank}". Choose one of: ${BANKS.map(([b]) => b).join(', ')}.`);
  if (last4 && !/^\d{3,4}$/.test(last4)) fail('The account digits must be the last 3 or 4 digits only (never the whole account number).');
  return { bank, last4, name: norm(clean(x.name, 60)), ref: norm(clean(x.ref, 60)) };
}

/**
 * Save a suggestion row (payerLinks/{key}) unless one is there already: waiting, rejected or confirmed before, it is never suggested
 * twice. One withdrawn because the payment it came from was undone (2.27.2) may be suggested again from another payment. true: saved.
 */
async function saveSuggestion(sid, row) {
  const ref = db().doc(`societies/${sid}/payerLinks/${row.key}`);
  return db().runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (cur.exists && (cur.data() || {}).status !== 'withdrawn') return false;
    tx.set(ref, row);
    return true;
  });
}

/**
 * Save one suggestion "this payer pays for bp" unless the register already says so, or it is already waiting or was rejected. Returns
 * the key, or '' when nothing was saved. from: { kind: 'statement' | 'slip' | 'admin', ref, pay?, day?, amount? }.
 */
export async function suggestLink(sid, by, { facts, bp, from, refSays = [] }) {
  if (!bpOk(bp) || !canRecognise(facts)) return '';
  const payers = await loadPayers(sid);
  const fit = matchPayers(facts, payers)[0] || null;
  if (fit && (fit.pays || []).includes(bp)) return '';
  const ident = identity(facts), key = linkKey(ident, bp);
  const row = {
    key, ident, payer: { bank: facts.bank || '', last4: facts.last4 || '', name: facts.name || '', ref: facts.ref || '' }, payerId: fit ? fit.id : '', bp,
    from: [{ kind: KINDS.includes(from && from.kind) ? from.kind : 'statement', ref: clean(from && from.ref, 120), pay: clean(from && from.pay, 12), day: clean(from && from.day, 10), amount: Number((from && from.amount) || 0) }],
    refSays: (refSays.length ? refSays : (facts.bps || []).filter((b) => b !== bp)).slice(0, 3), status: 'suggested', by: by.name, byEmail: by.email || '', ...(by.robot ? { robot: true } : {}), at: new Date(),
  };
  if (!(await saveSuggestion(sid, row))) return '';
  await log(sid, by, 'Payer link suggested', `${payerLabel(row.payer)} pays for ${bp} (from ${row.from[0].kind} ${row.from[0].pay || row.from[0].ref.slice(0, 40)})${row.refSays.length ? `; reference says ${row.refSays.join(', ')}` : ''}. Advice only: an admin confirms`);
  return key;
}

/** A payer as the admin pages show it, with the last 3 confirmed payments of the members it pays for. */
function payerRow(p, paysByBp) {
  const recent = (p.pays || []).flatMap((bp) => paysByBp[bp] || []).sort((a, b) => (a.paidOn < b.paidOn ? 1 : -1)).slice(0, 3);
  return { id: p.id, label: payerLabel(p), bank: p.bank || '', last4: p.last4 || '', names: p.names || [], refs: p.refs || [], pays: p.pays || [],
    links: (p.links || []).map((l) => ({ bp: l.bp, from: l.from || {}, suggestedBy: l.suggestedBy || '', confirmedBy: l.confirmedBy || '', confirmedAt: rules.toMs(l.confirmedAt) || null })),
    recent };
}
const sugRow = (s) => ({ key: s.key, payer: s.payer, label: payerLabel(s.payer), payerId: s.payerId || '', bp: s.bp, from: s.from || [], refSays: s.refSays || [], by: s.by || '', robot: !!s.robot, at: rules.toMs(s.at) || null });

/**
 * Full admins and the robot: the register and the suggestions waiting. { bp } narrows both to one member (the member page's
 * "Paid by"). Payers come with the last 3 confirmed payments of the members they pay for.
 */
export const adminPayers = onCall(async (req) => {
  const { sid, bp } = req.data || {};
  await asAdmin(req, sid, { full: true, robot: true });
  const [payers, links, pays] = await Promise.all([
    loadPayers(sid),
    SID_COL(sid, 'payerLinks').where('status', '==', 'suggested').limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
    SID_COL(sid, 'payments').where('status', '==', 'confirmed').limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
  ]);
  const paysByBp = {};
  for (const p of pays) (paysByBp[p.bp] = paysByBp[p.bp] || []).push({ no: p.no, amount: Number(p.amount || 0), paidOn: p.paidOn || '' });
  const one = bpOk(bp) ? String(bp) : '';
  return {
    payers: payers.filter((p) => !one || (p.pays || []).includes(one)).map((p) => payerRow(p, paysByBp)).sort((a, b) => (a.id < b.id ? -1 : 1)),
    suggestions: links.filter((s) => !one || s.bp === one).map(sugRow).sort((a, b) => (a.at || 0) - (b.at || 0)),
  };
});

/**
 * The robot (and full admins): "this payer pays for BP-…", as a suggestion for an admin to confirm. { bp, payer: { bank, last4, name,
 * ref }, from: { kind: 'statement' | 'slip', ref, pay } }. Refused: a payer that cannot be recognised (only a BP number, or a cash
 * deposit), and (2.27.2) a suggestion that does not come from a CONFIRMED payment for that same member: from.pay must be the P-number
 * of a payment an admin confirmed for bp. The register learns only from money a second admin checked, never from a reference.
 */
export const adminPayerSuggest = onCall(async (req) => {
  const { sid, bp, payer, from } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const B = codes.normBp(bp);
  if (!bpOk(B)) fail('Give the member number, for example BP-0939.');
  const no = String((from && from.pay) || '').trim().toUpperCase();
  if (!/^P-\d{4,6}$/.test(no)) fail('Give the confirmed payment this comes from (from.pay, for example P-0958). Only confirmed payments can suggest a payer link.');
  const p = (await db().doc(`societies/${sid}/payments/${no}`).get()).data();
  if (!p) fail(`${no} was not found.`);
  if (p.status !== 'confirmed') fail(`${no} is not confirmed (${String(p.status || 'not decided').replace(/-/g, ' ')}). Only confirmed payments can suggest a payer link.`);
  if (p.bp !== B) fail(`${no} was confirmed for ${p.bp}, not ${B}. A payer link is only suggested for the member the payment was confirmed for.`);
  const f = cleanPayer(payer);
  const facts = { ...f, bps: [] };
  if (!canRecognise(facts)) fail('Say how the payer can be known again: a name, or the bank with the last digits of the account or a reference.');
  const key = await suggestLink(sid, admin, { facts, bp: B, from: { kind: from && from.kind === 'slip' ? 'slip' : 'statement', ref: from && from.ref, pay: no, day: p.paidOn || '', amount: Number(p.amount || 0) } });
  return { ok: true, key, saved: !!key };
});

/**
 * Super admins only, after 2.26.0 is deployed (it can be run again: nothing is suggested twice). The robot's backfill: works out from
 * the confirmed payments and their bank lines and slip reads which payer pays for which member (payers.backfillPlan) and saves each
 * as a suggestion for an admin to confirm. dryRun: true shows the counts only and saves nothing. Claude cannot run it.
 */
export const adminPayerBackfill = onCall(async (req) => {
  const { sid, dryRun } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  const rows = async (c, q = (x) => x) => {
    const docs = (await q(SID_COL(sid, c)).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
    if (docs.length >= ledger.LEDGER_MAX) fail(`Too many ${c} to read in one go (${docs.length}). Ask a developer.`);
    return docs;
  };
  const [payments, deposits, statementLines, payers, links] = await Promise.all([
    rows('payments', (q) => q.where('status', '==', 'confirmed')), rows('deposits'), rows('statementLines'), loadPayers(sid), rows('payerLinks'),
  ]);
  const plan = backfillPlan({ payments, deposits, statementLines, payers, links });
  if (dryRun) return { dryRun: true, counts: plan.counts };
  let saved = 0;
  for (const s of plan.suggestions) {
    if (await saveSuggestion(sid, { ...s, status: 'suggested', by: PAYER_ROBOT.name, byEmail: '', ...BY_ROBOT, backfill: true, at: new Date() })) saved += 1;
  }
  await log(sid, admin, 'Payer register backfill', `${saved} payer links suggested from ${plan.counts.payments} confirmed payments (${plan.counts.lines} bank lines, ${plan.counts.slips} slips; ${plan.counts.unclear} could not be recognised, ${plan.counts.already} already in the register, ${plan.counts.refDiffers} with a reference that names another member). Advice only: an admin confirms each`);
  return { dryRun: false, counts: { ...plan.counts, saved } };
});

/** A link as kept on the payer: where it came from and who confirmed it when. */
const linkRec = (bp, from, admin, suggestedBy = '') => ({ bp, from, suggestedBy, confirmedBy: admin.name, confirmedByEmail: admin.email, confirmedAt: new Date() });

/** Add a name and a reference the payer is known by to its lists (no repeats, a few of each). */
function learn(p, f) {
  if (f.name && /[A-Z]{3,}/.test(f.name) && !(p.names || []).includes(f.name)) p.names = (p.names || []).concat([f.name]).slice(-MAX_NAMES);
  if (f.ref && !(p.refs || []).includes(f.ref)) p.refs = (p.refs || []).concat([f.ref]).slice(-MAX_REFS);
  if (!p.bank && f.bank) p.bank = f.bank;
  if (!p.last4 && f.last4) p.last4 = f.last4;
}

/**
 * One full admin (never the robot) confirms or rejects a suggestion: { key, decision: 'confirm' | 'reject', note }. Confirming adds
 * the BP number to the payer that fits (or a new payer, PY-…), with where it came from and who confirmed it when. Rejecting keeps the
 * suggestion as rejected, so it is never suggested again. Both are logged.
 */
export const adminPayerDecide = onCall(async (req) => {
  const { sid, key, decision, note } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^pl[0-9a-f]{16}$/.test(String(key || ''))) fail('Suggestion not found.');
  if (!['confirm', 'reject'].includes(decision)) fail('Choose confirm or reject.');
  const why = clean(note, 160);
  const sRef = db().doc(`societies/${sid}/payerLinks/${key}`);
  const s0 = (await sRef.get()).data();
  if (!s0) fail('Suggestion not found.');
  if (s0.status !== 'suggested') fail(`This suggestion was already ${s0.status} by ${s0.decidedBy || 'an admin'}.`);
  if (decision === 'reject') {
    await db().runTransaction(async (tx) => {
      const s = (await tx.get(sRef)).data();
      if (!s || s.status !== 'suggested') fail('This suggestion was already decided.');
      tx.update(sRef, { status: 'rejected', decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: new Date(), note: why });
    });
    await log(sid, admin, 'Payer link rejected', `${payerLabel(s0.payer)} for ${s0.bp}${why ? `: ${why}` : ''}`);
    return { ok: true, status: 'rejected' };
  }
  // The payer that fits now (the register may have grown since the suggestion), or a new one.
  const fit = (s0.payerId ? (await loadPayers(sid)).find((p) => p.id === s0.payerId) : null) || matchPayers({ ...s0.payer, bps: [] }, await loadPayers(sid))[0] || null;
  const id = fit ? fit.id : await nextNo(sid, 'nextPayer', 'PY-');
  const pRef = db().doc(`societies/${sid}/payers/${id}`);
  const from = { ...(s0.from && s0.from[0] ? s0.from[0] : {}), kind: (s0.from && s0.from[0] && s0.from[0].kind) || 'statement', suggestion: key };
  const out = await db().runTransaction(async (tx) => {
    const [s, cur] = await Promise.all([tx.get(sRef), tx.get(pRef)]).then((x) => x.map((d) => d.data()));
    if (!s || s.status !== 'suggested') fail('This suggestion was already decided.');
    const p = cur && !cur.removed ? cur : { id, bank: '', last4: '', names: [], refs: [], pays: [], links: [], createdAt: new Date(), createdBy: admin.name };
    learn(p, s.payer);
    const added = !(p.pays || []).includes(s.bp);
    if (added) { p.pays = (p.pays || []).concat([s.bp]).sort(); p.links = (p.links || []).concat([linkRec(s.bp, from, admin, s.by || '')]); }
    p.updatedAt = new Date();
    tx.set(pRef, p);
    tx.update(sRef, { status: 'confirmed', payerId: id, decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: new Date(), note: why });
    return { added, p };
  });
  await log(sid, admin, 'Payer link confirmed', `${id} ${payerLabel(out.p)} pays for ${s0.bp} (suggested by ${s0.by || 'the robot'} from ${from.kind} ${from.pay || String(from.ref || '').slice(0, 40)})${why ? `: ${why}` : ''}`);
  return { ok: true, status: 'confirmed', id, added: out.added };
});

/**
 * Full admins (never the robot) keep the register by hand:
 *   { op: 'add', payer: { bank, last4, name, ref }, bp }   a new payer that pays for bp (added by an admin, confirmed by them)
 *   { op: 'edit', id, payer: { bank, last4, names: [], refs: [] } }   how the payer is recognised
 *   { op: 'link', id, bp }                                  the payer pays for one more member
 *   { op: 'unlink', id, bp, reason }                         the payer no longer pays for bp (the page asks twice); kept in removed
 * Each is logged.
 */
export const adminPayerSave = onCall(async (req) => {
  const { sid, op, id, bp, payer, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const B = codes.normBp(bp || '');
  if (op === 'add') {
    if (!bpOk(B)) fail('Give the member number, for example BP-0939.');
    const f = cleanPayer(payer);
    if (!canRecognise({ ...f, bps: [] })) fail('Say how the payer can be known again: a name, or the bank with the last digits of the account or a reference.');
    if (matchPayers({ ...f, bps: [] }, await loadPayers(sid)).length) fail('A payer with these details is already in the register. Open it and add the member there.');
    const nid = await nextNo(sid, 'nextPayer', 'PY-');
    const p = { id: nid, bank: f.bank, last4: f.last4, names: f.name ? [f.name] : [], refs: f.ref ? [f.ref] : [], pays: [B], links: [linkRec(B, { kind: 'admin' }, admin)], createdAt: new Date(), createdBy: admin.name, updatedAt: new Date() };
    await db().doc(`societies/${sid}/payers/${nid}`).set(p);
    await log(sid, admin, 'Payer added', `${nid} ${payerLabel(p)} pays for ${B}`);
    return { ok: true, id: nid };
  }
  if (!/^PY-\d{4,6}$/.test(String(id || ''))) fail('Payer not found.');
  const ref = db().doc(`societies/${sid}/payers/${id}`);
  if (op === 'edit') {
    const x = payer && typeof payer === 'object' ? payer : {};
    const f = cleanPayer({ bank: x.bank, last4: x.last4 });
    const names = [...new Set((Array.isArray(x.names) ? x.names : []).map((n) => norm(clean(n, 60))).filter(Boolean))].slice(0, MAX_NAMES);
    const refs = [...new Set((Array.isArray(x.refs) ? x.refs : []).map((n) => norm(clean(n, 60))).filter(Boolean))].slice(0, MAX_REFS);
    if (!canRecognise({ bank: f.bank, last4: f.last4, name: names[0] || '', ref: refs[0] || '' })) fail('Keep a name, or the bank with the last digits of the account or a reference, so the payer can be known again.');
    const p = await db().runTransaction(async (tx) => {
      const p = (await tx.get(ref)).data();
      if (!p || p.removed) fail('Payer not found.');
      Object.assign(p, { bank: f.bank, last4: f.last4, names, refs, updatedAt: new Date() });
      tx.set(ref, p);
      return p;
    });
    await log(sid, admin, 'Payer changed', `${id} ${payerLabel(p)}`);
    return { ok: true, id };
  }
  if (!bpOk(B)) fail('Give the member number, for example BP-0939.');
  if (op === 'link') {
    if (!(await db().doc(`societies/${sid}/members/${B}`).get()).exists) fail('Member not found.');
    const p = await db().runTransaction(async (tx) => {
      const p = (await tx.get(ref)).data();
      if (!p || p.removed) fail('Payer not found.');
      if ((p.pays || []).includes(B)) fail(`${id} already pays for ${B}.`);
      p.pays = (p.pays || []).concat([B]).sort(); p.links = (p.links || []).concat([linkRec(B, { kind: 'admin' }, admin)]); p.updatedAt = new Date();
      tx.set(ref, p);
      return p;
    });
    await log(sid, admin, 'Payer link added', `${id} ${payerLabel(p)} pays for ${B}`);
    return { ok: true, id };
  }
  if (op === 'unlink') {
    const why = clean(reason, 160);
    if (why.length < 3) fail('Say why this payer no longer pays for the member.');
    const p = await db().runTransaction(async (tx) => {
      const p = (await tx.get(ref)).data();
      if (!p || p.removed) fail('Payer not found.');
      if (!(p.pays || []).includes(B)) fail(`${id} does not pay for ${B}.`);
      p.pays = p.pays.filter((x) => x !== B);
      const gone = (p.links || []).filter((l) => l.bp === B);
      p.links = (p.links || []).filter((l) => l.bp !== B);
      p.removedLinks = (p.removedLinks || []).concat(gone.map((l) => ({ ...l, removedBy: admin.name, removedByEmail: admin.email, removedAt: new Date(), why }))).slice(-20);
      p.updatedAt = new Date();
      tx.set(ref, p);
      return p;
    });
    await log(sid, admin, 'Payer link removed', `${id} ${payerLabel(p)} no longer pays for ${B}: ${why}`);
    return { ok: true, id };
  }
  fail('Choose add, edit, link or unlink.');
});

/**
 * For a bank line the robot (or an admin) recorded, or a slip the robot read: what the register says (payers.payerCheck, or null).
 * Never fails. 2.27.2: it suggests nothing. The payment is still waiting for a check and its member may be the wrong one (often the
 * BP number in the reference), so the register learns only once an admin confirms it (payerLearn). The warning for a payer the
 * register knows, whose reference names another member, stays: it helps the admin who checks.
 */
export async function payerNote(sid, admin, { kind, text, read, bp }) {
  try {
    return await registerCheck(sid, kind === 'slip' ? slipFacts(read) : lineFacts(text), bp);
  } catch { return null; }
}

/**
 * 2.27.2: a payment was just confirmed (adminDecidePayment). From its bank line (the statement line it was recorded from) and the
 * slip the robot read, suggest "this payer pays for <the member it was confirmed for>" for an admin to confirm, the same way as the
 * backfill (payers.backfillPlan, with this one payment). Nothing is suggested when the register already says so, or it was
 * suggested or rejected before. p: the payment as confirmed. Never fails the confirmation; returns how many were saved.
 */
export async function payerLearn(sid, p) {
  try {
    if (!p || !bpOk(p.bp) || !/^P-\d{4,6}$/.test(String(p.no || ''))) return 0;
    const [deposits, payers] = await Promise.all([
      SID_COL(sid, 'deposits').where('payNo', '==', p.no).limit(5).get().then((s) => s.docs.map((d) => d.data())), loadPayers(sid),
    ]);
    const plan = backfillPlan({ payments: [{ ...p, status: 'confirmed' }], deposits, payers, links: [] });
    let saved = 0;
    for (const s of plan.suggestions) {
      if (!(await saveSuggestion(sid, { ...s, status: 'suggested', by: PAYER_ROBOT.name, byEmail: '', ...BY_ROBOT, at: new Date() }))) continue;
      saved += 1;
      await log(sid, PAYER_ROBOT, 'Payer link suggested', `${payerLabel(s.payer)} pays for ${s.bp} (from ${p.no}, confirmed)${s.refSays.length ? `; reference says ${s.refSays.join(', ')}` : ''}. Advice only: an admin confirms`);
    }
    return saved;
  } catch { return 0; }
}

/**
 * 2.27.2: a payment was undone or rejected. A suggestion still waiting that came only from it is withdrawn (status 'withdrawn',
 * logged); one that also came from other payments keeps those and loses this one. Confirmed links in the register stay: taking a
 * member off a payer is an admin's choice (adminPayerSave unlink). Never fails the caller; returns how many were withdrawn.
 */
export async function payerUnlearn(sid, by, no, why = '') {
  try {
    const waiting = (await SID_COL(sid, 'payerLinks').where('status', '==', 'suggested').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data())
      .filter((s) => (s.from || []).some((f) => f && f.pay === no));
    let n = 0;
    for (const s0 of waiting) {
      const ref = db().doc(`societies/${sid}/payerLinks/${s0.key}`);
      const gone = await db().runTransaction(async (tx) => {
        const s = (await tx.get(ref)).data();
        if (!s || s.status !== 'suggested') return false;
        const left = (s.from || []).filter((f) => !(f && f.pay === no));
        if (left.length) { tx.update(ref, { from: left }); return false; }
        tx.update(ref, { status: 'withdrawn', withdrawnAt: new Date(), withdrawnBy: by.name || '', withdrawnWhy: `${no} ${why || 'was undone'}`.slice(0, 160) });
        return true;
      });
      if (!gone) continue;
      n += 1;
      await log(sid, by, 'Payer link withdrawn', `${payerLabel(s0.payer)} for ${s0.bp}: it came only from ${no}, which ${why || 'was undone'}`);
    }
    return n;
  } catch { return 0; }
}
