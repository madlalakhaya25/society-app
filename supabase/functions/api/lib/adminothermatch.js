// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.117.0, "Match it to its bank line": other money in recorded by hand (M-…) and its bank line (the rules: othermatch.js). It is asked, approved and
// taken off as "Join to money added by hand" is, with the same fix kinds (joinHand, untieHand; adminhandjoin.js and adminbanktools.js call these),
// but any full admin may ask, as it is about no member's money. Never Claude. Only the link is saved: the ledger, the other money record,
// payments and members stay as they are.
import { fail, db } from './core.js';
import { log, notOwnBp } from './adminauth.js';
import { askFix, fixOnce } from './fixes.js';
import * as ledger from './ledger.js';
import { bankFacts, freeIn, looseOf, peopleOf, savedLine } from './adminbanktools.js';
import { bankRecords } from './topup.js';
import { depositId } from './banklines.js';
import { closedLocks, holdsAny, namedIn } from './closemonth.js';
import { whoOf } from './tiematch.js';
import { matchFits, matchPlan, otherNoOf, otherStop, MATCH_DAYS } from './othermatch.js';
import { rand } from './fmt.js';

const S = (sid) => `societies/${sid}`, ref = (sid, path) => db().doc(`${S(sid)}/${path}`), read = async (r) => (await r.get()).data() || null;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100, short = (k) => String(k || '').slice(0, 7), many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
/** The most lines checked and shown for one entry. */
const SHOW_MAX = 8;

/** Which other money in on Bank and app a free line fits: the ledger entry ids (a set). d: what the page read (adminbankgap.gapData). */
export function matchable(d, free, handTies) {
  const byId = new Map(d.entries.map((e) => [e.id, e])), out = new Set();
  for (const o of d.others || []) {
    const id = ledger.otherEntryId(o.no), e = byId.get(id);
    if (o.dir === 'in' && !otherStop(o, e) && matchFits({ id, amount: o.amount, day: o.day }, free, handTies).length) out.add(id);
  }
  return out;
}

/** Everything matchPlan reads for one line. bf: every bank record, read already. */
async function factsOf(sid, bf, { lineKey, entry }) {
  const [other, ledgerEntry, line, lineTie, ht] = await Promise.all([read(ref(sid, `others/${otherNoOf(entry)}`)), read(ledger.ledgerRef(sid, entry)), savedLine(sid, lineKey), read(ref(sid, `statementLines/${lineKey}`)), read(ref(sid, 'private/handTies'))]);
  const old = line ? await depositId(line) : '', lineDeps = line ? bf.deposits.filter((d) => d.id === old || d.lineKey === line.key || bf.bank.depKey.get(d.id) === line.key) : [];
  return { other, ledgerEntry, line, lineTie, lineDeps, fitDeps: looseOf(bf, [], line).fitDeps, handTies: (ht || {}).ties || {}, depIds: [...new Set([...lineDeps.map((d) => d.id), old].filter(Boolean))] };
}
/** What already waits for this line or this entry: a fix of any kind, one of Claude's proposals, or a booking in Money out; or ''. but: a fix left out. */
async function waitsFor(sid, { lineKey, entry }, but = '') {
  const [fixes, props, books] = await Promise.all([db().collection(`${S(sid)}/fixes`).where('status', 'in', ['to-check', 'running']).limit(500).get(), read(ref(sid, 'private/proposalsOpen')), db().collection(`${S(sid)}/outBookings`).where('status', '==', 'open').limit(500).get()]);
  const about = [lineKey, otherNoOf(entry)], on = (x) => namedIn(x).some((n) => about.includes(n));
  const f = fixes.docs.map((d) => d.data()).find((x) => x.no !== but && on(x.data)), q = Object.entries((props || {}).open || {}).find(([, v]) => v && on(v.slots || []));
  const b = books.docs.map((d) => d.data()).find((x) => (x.items || []).some((i) => i && i.key === lineKey));
  return f ? f.no : q ? q[0] : b ? 'a booking in Money out' : '';
}
/** The members the line's words point at, and what the admin who decides must know about it (BP numbers only, never the words), or ''. */
async function doubtOf(sid, bf, line) {
  const w = whoOf(String(line.desc || ''), { people: peopleOf(await read(ref(sid, 'stats/roster'))) }), bps = [...new Set([...w.bps, ...w.names])];
  const tied = new Set([...bankRecords(bf.deposits, bf.lines, bf.bank).byKey.values()].flatMap((x) => x.nos)), near = (d) => Math.abs(Date.parse(d) - Date.parse(line.d)) <= MATCH_DAYS * 864e5;
  const n = (await db().collection(`${S(sid)}/payments`).where('amount', '==', c2(line.in)).limit(2000).get()).docs.map((d) => d.data())
    .filter((p) => ['to-check', 'confirmed'].includes(p.status) && !p.topUpOf && !tied.has(p.no) && near(p.paidOn)).length;
  return { bps, note: [bps.length ? `The line names ${bps.slice(0, 3).join(' and ')}: it may be their payment` : '', n ? `${many(n, 'payment', 'payments')} of ${rand(line.in)} near that day ${n === 1 ? 'has' : 'have'} no bank line` : ''].filter(Boolean).join('. ') };
}

/** For the box: the lines that fit this entry, each checked, with why not (only reads), as adminHandJoinList answers. */
export async function matchList(sid, entry) {
  const [other, e, bf, ht, locks] = await Promise.all([read(ref(sid, `others/${otherNoOf(entry)}`)), read(ledger.ledgerRef(sid, entry)), bankFacts(sid), read(ref(sid, 'private/handTies')), closedLocks(sid)]);
  const stop = otherStop(other, e);
  if (stop) fail(`This cannot be matched: ${stop}.`);
  const fits = matchFits({ id: entry, amount: other.amount, day: other.day }, freeIn(bf), (ht || {}).ties), rows = [];
  for (const x of fits.slice(0, SHOW_MAX)) {
    const f = await factsOf(sid, bf, { lineKey: x.key, entry }), plan = matchPlan({ lineKey: x.key, entry }, f), wait = plan.state === 'ok' ? await waitsFor(sid, { lineKey: x.key, entry }) : '';
    const why = plan.state !== 'ok' ? plan.why : locks.some((l) => holdsAny(l, [x.key, other.no])) ? 'its month is closed' : wait ? `it waits already (${wait})` : '';
    rows.push({ ...x, no: other.no, bp: '', amount: c2(other.amount), day: other.day, line: { d: f.line.d, desc: String(f.line.desc || ''), bal: c2(f.line.bal) }, ok: !why, why, note: why ? '' : (await doubtOf(sid, bf, f.line)).note });
  }
  return { rows: [...rows.filter((r) => r.ok), ...rows.filter((r) => !r.ok)], more: Math.max(0, fits.length - SHOW_MAX) };
}

/** A full admin asks (kind: joinHand). Everything is checked now, and again when a different full admin approves it. */
export async function matchAsk(sid, admin, kind, { key, entry, reason }) {
  const change = { lineKey: key, entry }, bf = await bankFacts(sid), f = await factsOf(sid, bf, change), plan = matchPlan(change, f);
  if (plan.state !== 'ok') fail(`These cannot be matched: ${plan.why}.`);
  const wait = await waitsFor(sid, change);
  if (wait) fail(`This bank line or ${f.other.no} waits already (${wait}). Decide that one first.`);
  const { bps, note } = await doubtOf(sid, bf, f.line), more = matchFits({ id: entry, amount: f.other.amount, day: f.other.day }, freeIn(bf), f.handTies).length - 1;
  for (const bp of bps) notOwnBp(admin, bp, 'a bank line that names it', 'match');
  return askFix(sid, admin, { kind, key, bps, reason, data: { key, entry, before: { d: f.line.d, amount: c2(f.line.in), bal: c2(f.line.bal), desc: String(f.line.desc || '').slice(0, 160) } },
    summary: `Match other money in ${f.other.no} (${plan.day}, ${rand(plan.amount)}) to bank line ${short(key)} (${f.line.d}, ${rand(f.line.in)}). ${[note, more > 0 && `${many(more, 'other bank line fits', 'other bank lines fit')} too`].filter(Boolean).map((x) => `${x}. `).join('')}No money moves` });
}

/** Approved (fixes.js): read and checked again in the one save that makes it, once. */
export async function applyMatch(sid, admin, { key, entry }) {
  if (!admin || admin.robot || admin.via) fail('Claude (the robot) cannot do this. A person must do it in the app.');
  const change = { lineKey: key, entry }, no = otherNoOf(entry), f = await factsOf(sid, await bankFacts(sid), change), wait = await waitsFor(sid, change, admin.fix || '');
  if (wait) fail(`This bank line or ${no} waits already (${wait}). Decide that one first.`);
  return db().runTransaction(async (tx) => {
    const htRef = ref(sid, 'private/handTies'), [ls, st, ht, os, le, ...ds] = await tx.getAll(ref(sid, `bankLines/${key}`), ref(sid, `statementLines/${key}`), htRef, ref(sid, `others/${no}`), ledger.ledgerRef(sid, entry), ...f.depIds.map((id) => ref(sid, `deposits/${id}`)));
    const line = ls.exists ? { ...ls.data(), key } : null, ties = (ht.data() || {}).ties || {};
    const plan = matchPlan(change, { ...f, line, lineTie: st.exists ? st.data() : null, handTies: ties, other: os.data() || null, ledgerEntry: le.exists ? le.data() : null, lineDeps: ds.filter((x) => x.exists).map((x) => x.data()) });
    if (plan.state !== 'ok') fail(`These cannot be matched: ${plan.why}.`);
    fixOnce(tx, sid, admin);
    const at = new Date(), fix = admin.fix || '';
    tx.update(ref(sid, `bankLines/${key}`), { handTie: { entry, bp: '', amount: plan.amount, day: plan.day, fix, by: admin.askedBy || admin.name, approvedBy: admin.approvedBy || '', at } });
    tx.set(htRef, { ...(ht.data() || {}), ties: { ...ties, [entry]: { key, fix, at } } });
    log(sid, admin, 'Other money matched to its bank line', `${fix} ${no} ${rand(plan.amount)} of ${plan.day}: bank line ${short(key)} ${line.d}. No money moved`, tx);
    return { key, other: no, amount: plan.amount };
  });
}
