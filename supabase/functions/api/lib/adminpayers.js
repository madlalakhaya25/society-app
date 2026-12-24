// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The payer register (2.26.0): who pays for which member, filled by the robot and confirmed by an admin (payers.js has the rules).
//   payers/{PY-0001}       a payer: how the bank or the slip shows them (bank, last digits of the account when known, names,
//                          references) and pays: [BP numbers], each link with where it came from and who confirmed it when
//   payerLinks/{pl…}       a suggestion "this payer pays for BP-…" (from the backfill, or the bank line or slip of a payment an admin
//                          has just confirmed), until one full admin confirms or rejects it (To do > Payer links to confirm).
//                          2.27.2: only ever from CONFIRMED payments, for the member each was confirmed for (never while a payment
//                          waits for a check, never from the BP number in the reference); withdrawn when that payment is undone
// 2.36.0 (the owner, 19 Dec 2026: the list was far too long): a payer is a person's name (payers.cleanName: never a reference, a bank or
// "Payment"), or the bank with the account digits; one person written two ways is one payer (payers.samePerson). The admins are asked
// only about a payer who paid for two or more BP numbers (one item for all of them) or whose name is not the member's
// (payers.payerReview). A payer who pays only for their own BP number is linked without a question: as their payment is confirmed
// (payerLearn), and the ones waiting from before with one tap (adminPayerTidy). Old suggestions with no payer in them are left out
// when read, and closed by that same tap; nothing is rewritten on its own.
// The robot only suggests: it may read the register and send a suggestion (adminPayers, adminPayerSuggest). It can never confirm or
// reject a link, add, edit or remove one, or run the backfill. Nothing here changes a payment, a hold or a member. Admins only:
// browsers cannot read these collections (reads.js), and members never see them.
import { onCall, fail, db, HttpsError } from './core.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as codes from './codes.js';
import { asAdmin, log, nextNo } from './adminauth.js';
import { lineFacts, slipFacts, payerCheck, identity, linkKey, canRecognise, matchPayers, backfillPlan, norm, payerLabel, BANKS, cleanName, payerReview,
  payerText, memoryKey, memoryLearn, memoryUnlearn, memoryForget, memoryMap, MEMORY_KEY } from './payers.js';

/** Who made a suggestion the backfill or the record check made (not a person, never an email that can sign in). */
/** Marks a suggestion the app's own matching made (kept apart: only actions Claude may use say robot: true, robot.test.mjs). */
const BY_ROBOT = Object.freeze({ robot: true });
export const PAYER_ROBOT = { name: 'Robot (payer check)', email: '' };
/**
 * 2.36.0: who links a payer to their own BP number when their payment is confirmed (payerLearn). Not Claude and not a person: the rule
 * "the name is the member's own, and this payer pays for no other member", applied to money a second admin has just confirmed.
 */
export const OWN_NAME = { name: 'Own name (the app)', email: '' };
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
  // 2.36.0: the name is a person's name or nothing (payers.cleanName): never a reference, a bank or "Payment".
  return { bank, last4, name: cleanName(clean(x.name, 60)), ref: norm(clean(x.ref, 60)) };
}
/** 2.36.0: what to say when a payer cannot be known again. */
const NOT_KNOWN = 'Give the payer\'s name (an initial or first name, and the surname), or the bank with the last digits of the account. A reference, a bank or a word like "Payment" is not a payer.';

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
  const [payers, links, pays, members] = await Promise.all([
    loadPayers(sid),
    SID_COL(sid, 'payerLinks').where('status', '==', 'suggested').limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
    ledger.allData(SID_COL(sid, 'payments').where('status', '==', 'confirmed'), 'no', 'payments'), // page by page (2.30.0)
    memberNames(sid),
  ]);
  const paysByBp = {};
  for (const p of pays) (paysByBp[p.bp] = paysByBp[p.bp] || []).push({ no: p.no, amount: Number(p.amount || 0), paidOn: p.paidOn || '' });
  const one = bpOk(bp) ? String(bp) : '';
  // 2.36.0: what the admins are asked (payers.payerReview). The members' names are used to tell an own-name payer, but are not
  // sent back (Claude may read this list).
  const rv = payerReview({ suggestions: links, payers, members });
  return {
    payers: payers.filter((p) => !one || (p.pays || []).includes(one)).map((p) => payerRow(p, paysByBp)).sort((a, b) => (a.id < b.id ? -1 : 1)),
    suggestions: links.filter((s) => !one || s.bp === one).map(sugRow).sort((a, b) => (a.at || 0) - (b.at || 0)),
    items: rv.items.filter((it) => !one || it.bps.some((r) => r.bp === one)).map((it) => ({ ...it, bps: it.bps.map(({ who, ...r }) => r) })),
  };
});

/** 2.36.0: the members' names by BP number, for payers.payerReview (admins only; never sent to Claude). */
export async function memberNames(sid, docs = null) {
  const list = docs || (await SID_COL(sid, 'members').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  return Object.fromEntries(list.filter((m) => m && m.bp).map((m) => [m.bp, { name: m.name || '', surname: m.surname || '' }]));
}

/** 2.36.0: what the admins are asked now (payers.payerReview), from the suggestions waiting, the register and the members. */
export async function reviewNow(sid, { members: list = null } = {}) {
  // list (2.63.1): every member, when the caller has read them already (To do's shared reads), so they are not read again.
  const [links, payers, members] = await Promise.all([
    SID_COL(sid, 'payerLinks').where('status', '==', 'suggested').limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
    loadPayers(sid), memberNames(sid, list),
  ]);
  return payerReview({ suggestions: links, payers, members });
}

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
  if (!canRecognise(facts)) fail(NOT_KNOWN);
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
    return docs; // 2.68.0: every row (store.js reads on page by page past 5,000, or fails itself when it cannot)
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
  const name = cleanName(f.name); // 2.36.0: never a reference or a bank (a suggestion from before is cleaned as it is confirmed)
  if (name && !(p.names || []).includes(name)) p.names = (p.names || []).concat([name]).slice(-MAX_NAMES);
  if (f.ref && !(p.refs || []).includes(f.ref)) p.refs = (p.refs || []).concat([f.ref]).slice(-MAX_REFS);
  if (!p.bank && f.bank) p.bank = f.bank;
  if (!p.last4 && f.last4) p.last4 = f.last4;
}

/**
 * One suggestion decided (adminPayerDecide, adminPayerTidy, payerLearn). Confirming adds the BP number to the payer: `into` when
 * given (2.36.0: the other ways one person was written go into the same payer), else the payer that fits now (the register may have
 * grown since the suggestion), else a new one (PY-…). Rejecting keeps the suggestion as rejected, so it is never suggested again.
 * 2.36.0: a suggestion with no payer in it (only a reference or a bank) is never confirmed. Both are logged.
 */
async function decideOne(sid, admin, key, decision, why, { into = '' } = {}) {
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
    return { status: 'rejected', bp: s0.bp };
  }
  const facts = { ...(s0.payer || {}), name: cleanName((s0.payer || {}).name), bps: [] };
  if (!canRecognise(facts)) fail(`There is no payer in this suggestion (only a reference or a bank), so it cannot be confirmed. ${NOT_KNOWN}`);
  const payers = await loadPayers(sid);
  const fit = (into && payers.find((p) => p.id === into)) || (s0.payerId ? payers.find((p) => p.id === s0.payerId) : null) || matchPayers(facts, payers)[0] || null;
  const id = fit ? fit.id : into || await nextNo(sid, 'nextPayer', 'PY-');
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
  return { status: 'confirmed', id, added: out.added, bp: s0.bp };
}
const KEY_RE = /^pl[0-9a-f]{16}$/;

/**
 * One full admin (never the robot) confirms or rejects: { key, decision: 'confirm' | 'reject', note }, or (2.36.0) { keys: [...] }:
 * the suggestions of one payer, the ways one person was written and the BP numbers they paid for, checked once. Confirming puts
 * them all in ONE payer; rejecting rejects each. Each is logged.
 */
export const adminPayerDecide = onCall(async (req) => {
  const { sid, key, keys, decision, note } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const list = [...new Set(Array.isArray(keys) ? keys.map(String) : [String(key || '')])];
  if (!list.length || list.length > 30 || !list.every((k) => KEY_RE.test(k))) fail('Suggestion not found.');
  if (!['confirm', 'reject'].includes(decision)) fail('Choose confirm or reject.');
  const why = clean(note, 160);
  let id = '', added = false, status = '';
  for (const k of list) {
    const r = await decideOne(sid, admin, k, decision, why, { into: id });
    status = r.status;
    if (r.id) id = r.id;
    added = added || !!r.added;
  }
  return { ok: true, status, ...(id ? { id, added } : {}), n: list.length };
});

/** At most this many waiting suggestions are decided in one tap of adminPayerTidy (tap again for the rest). */
const TIDY_MAX = 60;

/**
 * 2.36.0, one full admin (never the robot), after reading the counts: tidies the "Who pays for whom" list as it was before 2.36.0.
 *   - a payer who pays only for their own BP number (the name is the member's, or the register already links them to that member)
 *     is confirmed: the same as tapping Confirm on each, done by this admin, each logged;
 *   - a suggestion with no payer in it (only a reference, a bank or one word) is closed (status 'withdrawn', with the reason; kept);
 *   - everything else stays for the admins to check (a payer of two or more BP numbers, a name that is not the member's).
 * dryRun: the counts only, nothing saved. Nothing is deleted or rewritten: each suggestion keeps its history.
 */
export const adminPayerTidy = onCall(async (req) => {
  const { sid, dryRun } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const rv = await reviewNow(sid);
  if (dryRun) return { dryRun: true, counts: rv.counts };
  let linked = 0, closed = 0, budget = TIDY_MAX;
  for (const q of rv.quiet) {
    if (budget <= 0) break;
    let into = q.payerId || '';
    for (const k of q.keys) {
      budget -= 1;
      try { const r = await decideOne(sid, admin, k, 'confirm', 'Own name: pays only for their own BP number', { into }); into = r.id || into; linked += 1; } catch { /* decided meanwhile */ }
    }
  }
  for (const k of rv.junk) {
    if (budget <= 0) break;
    budget -= 1;
    const ref = db().doc(`societies/${sid}/payerLinks/${k}`);
    const done = await db().runTransaction(async (tx) => {
      const s = (await tx.get(ref)).data();
      if (!s || s.status !== 'suggested') return false;
      tx.update(ref, { status: 'withdrawn', withdrawnAt: new Date(), withdrawnBy: admin.name, withdrawnByEmail: admin.email, withdrawnWhy: 'No payer in it: only a reference, a bank or one word' });
      return true;
    });
    if (done) closed += 1;
  }
  const left = Math.max(0, rv.counts.quiet + rv.counts.junk - linked - closed);
  await log(sid, admin, 'Payer list tidied', `${linked} payers who pay only for their own BP number linked, ${closed} suggestions with no payer in them closed${left ? `, ${left} left for the next tap` : ''}; ${rv.counts.items} left for the admins to check`);
  return { ok: true, linked, closed, left, items: rv.counts.items };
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
    if (!canRecognise({ ...f, bps: [] })) fail(NOT_KNOWN);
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
    const names = [...new Set((Array.isArray(x.names) ? x.names : []).map((n) => cleanName(clean(n, 60))).filter(Boolean))].slice(0, MAX_NAMES);
    const refs = [...new Set((Array.isArray(x.refs) ? x.refs : []).map((n) => norm(clean(n, 60))).filter(Boolean))].slice(0, MAX_REFS);
    if (!canRecognise({ bank: f.bank, last4: f.last4, name: names[0] || '', ref: refs[0] || '' })) fail(NOT_KNOWN);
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
 * 2.36.0: when the payer's name is the member's own and this person pays for no other member (payers.payerReview, with the
 * suggestions waiting and the register), the link is confirmed at once by the rule (OWN_NAME), logged, with no question for the
 * admins. Anything else stays a suggestion.
 */
export async function payerLearn(sid, p) { try { return await learnPayer(sid, p); } catch { return 0; } }
/** payerLearn, but a failure is thrown, so afterpay.js can keep it as a fault and try again. Safe to run again for the same payment. */
export async function learnPayer(sid, p) {
  if (!p || !bpOk(p.bp) || !/^P-\d{4,6}$/.test(String(p.no || ''))) return 0;
  const [deposits, payers, waiting, mem] = await Promise.all([
    SID_COL(sid, 'deposits').where('payNo', '==', p.no).limit(5).get().then((s) => s.docs.map((d) => d.data())), loadPayers(sid),
    SID_COL(sid, 'payerLinks').where('status', '==', 'suggested').limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
    db().doc(`societies/${sid}/members/${p.bp}`).get().then((d) => d.data()),
  ]);
  const plan = backfillPlan({ payments: [{ ...p, status: 'confirmed' }], deposits, payers, links: [] });
  const members = mem ? { [p.bp]: { name: mem.name || '', surname: mem.surname || '' } } : {};
  let saved = 0;
  for (const s of plan.suggestions) {
    const row = { ...s, status: 'suggested', by: PAYER_ROBOT.name, byEmail: '', ...BY_ROBOT, at: new Date() };
    const fresh = await saveSuggestion(sid, row);
    // 2.77.0: saved by an earlier run that stopped halfway: only the own-name link below is still to do.
    if (!fresh && !waiting.some((w) => w.key === s.key && (w.from || []).some((f) => f && f.pay === p.no))) continue;
    if (fresh) saved += 1;
    const q = payerReview({ suggestions: waiting.filter((w) => w.key !== s.key).concat([row]), payers, members }).quiet.find((x) => x.keys.includes(s.key));
    if (q) {
      try { await decideOne(sid, OWN_NAME, s.key, 'confirm', `Own name: ${p.no} was confirmed for ${p.bp}, and this payer pays for no other member`, { into: q.payerId }); continue; } catch (e) { if (!(e instanceof HttpsError)) throw e; /* a refusal: it stays a suggestion */ }
    }
    if (fresh) await log(sid, PAYER_ROBOT, 'Payer link suggested', `${payerLabel(s.payer)} pays for ${s.bp} (from ${p.no}, confirmed)${s.refSays.length ? `; reference says ${s.refSays.join(', ')}` : ''}. Advice only: an admin confirms`);
  }
  return saved;
}

/**
 * 2.27.2: a payment was undone or rejected. A suggestion still waiting that came only from it is withdrawn (status 'withdrawn',
 * logged); one that also came from other payments keeps those and loses this one. Confirmed links in the register stay: taking a
 * member off a payer is an admin's choice (adminPayerSave unlink). Never fails the caller; returns how many were withdrawn.
 */
export async function payerUnlearn(sid, by, no, why = '') { try { return await unlearnPayer(sid, by, no, why); } catch { return 0; } }
/** payerUnlearn, but a failure is thrown (afterpay.js). Safe to run again. */
export async function unlearnPayer(sid, by, no, why = '') {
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
  // 2.36.0: a link the rule made from this payment (OWN_NAME, payerLearn) is taken off too, kept in removedLinks with the reason:
  // the register learns only from money that stays confirmed. Links an admin confirmed stay (taking them off is an admin's choice).
  for (const p0 of await loadPayers(sid)) {
    if (!(p0.links || []).some((l) => l.confirmedBy === OWN_NAME.name && l.from && l.from.pay === no)) continue;
    const ref = db().doc(`societies/${sid}/payers/${p0.id}`);
    const gone = await db().runTransaction(async (tx) => {
      const p = (await tx.get(ref)).data();
      if (!p || p.removed) return [];
      const out = (p.links || []).filter((l) => l.confirmedBy === OWN_NAME.name && l.from && l.from.pay === no);
      if (!out.length) return [];
      const bps = out.map((l) => l.bp);
      p.links = (p.links || []).filter((l) => !out.includes(l));
      p.pays = (p.pays || []).filter((b) => !bps.includes(b) || p.links.some((l) => l.bp === b));
      p.removedLinks = (p.removedLinks || []).concat(out.map((l) => ({ ...l, removedBy: by.name || '', removedByEmail: by.email || '', removedAt: new Date(), why: `${no} ${why || 'was undone'}`.slice(0, 160) }))).slice(-20);
      p.updatedAt = new Date();
      tx.set(ref, p);
      return bps;
    });
    if (!gone.length) continue;
    n += gone.length;
    await log(sid, by, 'Payer link removed', `${p0.id} ${payerLabel(p0)} no longer pays for ${gone.join(', ')}: it was linked by its own name from ${no}, which ${why || 'was undone'}`);
  }
  return n;
}

/* ---------------- 2.59.0 (Bank vs app R3): the payer memory ---------------- */
// payerMemory/{pm…}: { key, text, bps: { BP-…: { n, first, last, lines } }, forgot } (payers.js has the rules). Full admins only: no
// browser and no robot can read it (reads.js), and the robot cannot call these. It learns only from approved ties and confirmed
// payments recorded from a bank line; it never changes a payment, a tie or a member. Its words are never logged.
const memRef = (sid, key) => db().doc(`societies/${sid}/payerMemory/${key}`);

/** The payer memory, as tiematch.js uses it (payers.memoryMap). Never fails: no memory is an empty map. */
export async function loadMemory(sid) {
  try { return memoryMap((await SID_COL(sid, 'payerMemory').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data())); } catch { return new Map(); }
}

/**
 * Learn from approved ties: each { line: { key, desc, d }, bps } (the bank line and the members of the confirmed payments it is now
 * tied to). Each line counts once per BP number. Never fails the caller (a tie or a confirmation); returns how many were learned.
 */
export async function memoryLearnTies(sid, ties) {
  let n = 0;
  for (const t of ties || []) { try { n += await learnTie(sid, t); } catch { /* learning never gets in the way */ } }
  return n;
}
/** One tie of memoryLearnTies; a failure is thrown. */
async function learnTie(sid, t) {
  const text = payerText(t && t.line && t.line.desc);
  const bps = [...new Set(((t && t.bps) || []).filter((b) => bpOk(b)))];
  if (!text || !bps.length || !t.line.key) return 0;
  const ref = memRef(sid, memoryKey(text));
  return db().runTransaction(async (tx) => {
    let e = (await tx.get(ref)).data() || null, got = 0;
    for (const bp of bps) { const x = memoryLearn(e, { text, bp, line: t.line.key, day: String(t.line.d || '') }); if (x) { e = x; got += 1; } }
    if (got) tx.set(ref, { ...e, updatedAt: new Date() });
    return got;
  });
}

/** A tie put back: that line no longer teaches these BP numbers. Never fails the caller. */
export async function memoryUnlearnTie(sid, line, bps) {
  try {
    const text = payerText(line && line.desc);
    if (!text || !line.key) return 0;
    const ref = memRef(sid, memoryKey(text));
    return await db().runTransaction(async (tx) => {
      const e = memoryUnlearn((await tx.get(ref)).data() || null, line.key, bps || []);
      if (!e) return 0;
      tx.set(ref, { ...e, updatedAt: new Date() });
      return 1;
    });
  } catch { return 0; }
}

/**
 * A payment was just confirmed by a different admin (adminDecidePayment): the bank lines it was recorded from (one line recorded from
 * the statement, a split, or a group of lines: payment.lineKeys, 2.59.0) teach the memory its member. A failure is thrown (2.77.0:
 * afterpay.js runs it after the answer, keeps the failure and tries again). Safe to run again: each line counts once.
 */
export async function learnMemory(sid, p) {
  // A buddy's payment teaches nothing: someone who helped once is not the member's payer (as backfillPlan, 2.58.1).
  if (!p || p.buddy || !bpOk(p.bp) || !/^P-\d{4,6}$/.test(String(p.no || ''))) return 0;
  const ties = [];
  const keys = [...new Set((p.lineKeys || []).filter((k) => /^L[0-9a-f]{16}$/.test(String(k))))].slice(0, 8);
  for (const k of keys) { const l = (await db().doc(`societies/${sid}/bankLines/${k}`).get()).data(); if (l && l.desc) ties.push({ line: { key: k, desc: l.desc, d: l.d }, bps: [p.bp] }); }
  for (const d of (await SID_COL(sid, 'deposits').where('payNo', '==', p.no).limit(5).get()).docs.map((x) => ({ id: x.id, ...x.data() }))) {
    if (d.status === 'assigned' && d.desc) ties.push({ line: { key: d.lineKey || d.id, desc: d.desc, d: d.date || '' }, bps: [p.bp] });
  }
  let n = 0;
  for (const t of ties) n += await learnTie(sid, t);
  return n;
}

/** Full admins: what the memory learned, newest first: [{ key, text, bps: [{ bp, n, first, last }], forgot: n }]. Never for Claude. */
export const adminPayerMemory = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid, { full: true });
  const list = (await SID_COL(sid, 'payerMemory').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data()).filter((e) => e && e.key && e.text);
  const lastOf = (r) => r.bps.reduce((t, x) => (x.last > t ? x.last : t), '');
  const rows = list.map((e) => ({ key: e.key, text: e.text, forgot: Object.keys(e.forgot || {}).length,
    bps: Object.entries(e.bps || {}).filter(([, x]) => x && x.n > 0).map(([bp, x]) => ({ bp, n: x.n, first: x.first || '', last: x.last || '' })).sort((a, b) => b.n - a.n || (a.bp < b.bp ? -1 : 1)) }))
    .filter((r) => r.bps.length);
  rows.sort((a, b) => (lastOf(a) < lastOf(b) ? 1 : lastOf(a) > lastOf(b) ? -1 : 0));
  return { rows: rows.slice(0, 500), more: Math.max(0, rows.length - 500) };
});

/**
 * Full admins: forget a BP number the memory learned wrongly (one full admin: it only makes the matching less sure; it moves no money).
 * The lines it learned from never teach it again. Logged with the BP number and counts only, never the payer's words. Never for Claude.
 */
export const adminPayerForget = onCall(async (req) => {
  const { sid, key, bp } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!MEMORY_KEY.test(String(key || ''))) fail('Unknown payer memory.');
  if (!bpOk(bp)) fail('Choose the BP number to forget.');
  const ref = memRef(sid, String(key));
  const n = await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    const e = memoryForget(cur || null, String(bp), admin.name);
    if (!e) fail('The app does not remember that payer for this member (already forgotten?).');
    tx.set(ref, { ...e, updatedAt: new Date() });
    const k = cur.bps[bp].n;
    log(sid, admin, 'Payer memory forgotten', `The app no longer links one payer to ${bp} (it had learned it from ${k} approved ${k === 1 ? 'tie' : 'ties'}). Ties already made stay`, tx);
    return k;
  });
  return { ok: true, bp: String(bp), was: n };
});
