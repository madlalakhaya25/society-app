// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.109.0, "Join to money added by hand" (Bank and app). Money paid ahead that an admin added by hand and the bank line it came from are one
// thing recorded twice in Bank vs app: "in the app, not in the bank" and "in the bank, not in the app". Until now only Claude could propose to
// tie them (tieHandMoney, banktools.js), and only when the line names that member alone; for a line with no name, or two members with the
// same name, nobody could. Now a super admin picks the two and says why, and a different full admin approves it (fixes.js, as every such fix:
// alone only while "Super admin confirms alone" is on, never for their own membership, never Claude).
// The checks are the ones of tieHandMoney (banktools.handTiePlan, person: true), when it is asked and again in the save that makes it:
// everything but "the line names this member alone". A line with another member's BP number is still refused. No money moves: the ledger,
// money paid ahead and holds stay as they are. It is undone with "Untie from money added by hand" (adminUntieHand).
// 2.117.0: the same for other money in recorded by hand (entry oth-M-…): adminothermatch.js, called from here. Any full admin asks for that one.
//   adminHandJoinList  for one line or one entry: what fits it, each checked, with why not (only reads)
//   adminHandJoin      a super admin asks; the fix kind joinHand makes it
import { onCall, fail, db } from './core.js';
import { asAdmin, notOwnBp } from './adminauth.js';
import { registerFix, askFix } from './fixes.js';
import * as ledger from './ledger.js';
import * as rules from './rules.js';
import * as B from './banktools.js';
import { applyTieHand, bankFacts, freeIn, handFacts, joinWhy } from './adminbanktools.js';
import { closedLocks, holdsAny } from './closemonth.js';
import { bankRecords } from './topup.js';
import { OTHER_ENTRY } from './othermatch.js'; // 2.117.0
import { applyMatch, matchable, matchAsk, matchList } from './adminothermatch.js';
import { handBp } from './pairwords.js';
import { rand } from './fmt.js';

export const JOIN_KIND = 'joinHand';
/** The most that are checked and shown for one line or one entry. */
export const JOIN_MAX = 8;
const S = (sid) => `societies/${sid}`;
const LINE_KEY = /^L[0-9a-f]{16}$/;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const short = (k) => String(k || '').slice(0, 7);
const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;

/** The money added by hand in the ledger, as joinFits reads it. */
const handsIn = (entries) => (entries || []).filter((e) => e && e.kind === 'credit' && B.ENTRY.test(String(e.id || ''))).map((e) => ({ id: e.id, bp: e.bp || handBp(e.id), amount: Number(e.amount || 0), day: e.day }));
/** The entries a bank line holds: private/handTies, and the lines themselves. */
const heldBy = (ties, lines) => ({ ...Object.fromEntries((lines || []).filter(B.handTied).map((l) => [l.handTie.entry, { key: l.key }])), ...(ties || {}) });
const tiesNow = async (sid) => ((await db().doc(`${S(sid)}/private/handTies`).get()).data() || {}).ties || {};

/**
 * Which rows of Bank and app may offer it: { keys, entries } (sets), from the records the page has read already (adminbankgap.gapData). Only
 * the amount, the days and what is free: the list checks the rest. 2.117.0: others, the other money in a free line fits (its ledger entry ids).
 */
export async function joinable(sid, d) {
  const bf = { deposits: d.deposits, lines: d.ties.map((t) => ({ ...t, id: t.key })), bank: { lines: d.lines, depKey: d.depKey } };
  const free = freeIn(bf), held = heldBy(await tiesNow(sid), d.lines), fits = B.joinFits({ entries: handsIn(d.entries), lines: free, handTies: held });
  return { keys: new Set(fits.map((x) => x.key)), entries: new Set(fits.map((x) => x.entry)), others: matchable(d, free, held) };
}

/** Everything that fits a line (key) or an entry, nearest day first: { fits: [{ key, entry }], lineBy, entryBy }. */
async function fitsOf(sid, { key = '', entry = '' }) {
  const [bf, entries, ties] = await Promise.all([bankFacts(sid), ledger.allData(db().collection(`${S(sid)}/ledger`).where('kind', '==', 'credit'), 'id', 'ledger'), tiesNow(sid)]);
  const hands = handsIn(entries), lineBy = new Map(bf.bank.lines.map((l) => [l.key, l])), entryBy = new Map(hands.map((e) => [e.id, e]));
  const far = (x) => Math.abs(Date.parse(lineBy.get(x.key).d) - Date.parse(entryBy.get(x.entry).day));
  const all = B.joinFits({ entries: hands, lines: freeIn(bf), handTies: heldBy(ties, bf.bank.lines) });
  return { bf, all, fits: all.filter((x) => (key ? x.key === key : x.entry === entry)).sort((a, b) => far(a) - far(b) || (a.entry < b.entry ? -1 : 1)), lineBy, entryBy };
}
/** The two as the shared check and save read them (adminbanktools handFacts, applyTieHand). */
const asked = (key, entry, no = '') => ({ person: true, no, target: { bp: handBp(entry) }, change: { lineKey: key, entry } });
/**
 * What the person who decides must know when the line does not name this member alone, or '': that, and how many payments of other members, of
 * this amount and near this day, have no bank line either (the line could be one of those).
 */
async function doubtOf(sid, bf, line, bp, people) {
  if (B.namesOnly(line.desc, bp, people)) return '';
  const tied = new Set([...bankRecords(bf.deposits, bf.lines, bf.bank).byKey.values()].flatMap((x) => x.nos)), near = (d) => Math.abs(Date.parse(d) - Date.parse(line.d)) <= B.TIE_DAYS * 864e5;
  const pays = (await db().collection(`${S(sid)}/payments`).where('amount', '==', c2(line.in)).limit(2000).get()).docs.map((d) => d.data())
    .filter((p) => p.bp !== bp && ['to-check', 'confirmed'].includes(p.status) && !p.topUpOf && !tied.has(p.no) && near(p.paidOn)).length;
  return `The line does not name ${bp} alone${pays ? `, and ${n(pays, 'payment of another member', 'payments of other members')} of ${rand(line.in)} near that day ${pays === 1 ? 'has' : 'have'} no bank line` : ''}`;
}
/** A join of this line or this entry that waits already: its number, or ''. */
async function waitingJoin(sid, key, entry) {
  const list = (await db().collection(`${S(sid)}/fixes`).where('status', 'in', ['to-check', 'running']).limit(500).get()).docs.map((d) => d.data());
  const f = list.find((x) => x.kind === JOIN_KIND && x.data && (x.data.key === key || x.data.entry === entry));
  return f ? f.no : '';
}

export const adminHandJoinList = onCall(async (req) => {
  const { sid, key, entry } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  const k = String(key || ''), e = String(entry || '');
  if (OTHER_ENTRY.test(e) && !key) return matchList(sid, e); // 2.117.0
  if (!(LINE_KEY.test(k) && !entry) && !(B.ENTRY.test(e) && !key)) fail('Choose a bank line or money added by hand.');
  const { bf, fits, lineBy, entryBy } = await fitsOf(sid, LINE_KEY.test(k) ? { key: k } : { entry: e });
  const rows = [], locks = await closedLocks(sid);
  for (const x of fits.slice(0, JOIN_MAX)) {
    const l = lineBy.get(x.key), h = entryBy.get(x.entry), prop = asked(x.key, x.entry), f = await handFacts(sid, society, prop), plan = B.handTiePlan(prop, f);
    const no = plan.state === 'ok' ? await waitingJoin(sid, x.key, x.entry) : '';
    const why = plan.state !== 'ok' ? plan.why : locks.some((y) => holdsAny(y, [x.key, x.entry])) ? 'its month is closed' : no ? `this is asked already (${no}): it waits for a second admin` : '';
    rows.push({ ...x, bp: h.bp, amount: c2(h.amount), day: h.day, line: { d: l.d, desc: String(l.desc || ''), bal: c2(l.bal) }, ok: !why, why, note: why ? '' : await doubtOf(sid, bf, l, h.bp, f.people) });
  }
  return { rows: [...rows.filter((r) => r.ok), ...rows.filter((r) => !r.ok)], more: Math.max(0, fits.length - JOIN_MAX) };
});

export const adminHandJoin = onCall(async (req) => {
  const { sid, key, entry, reason } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (OTHER_ENTRY.test(String(entry || '')) && LINE_KEY.test(String(key || ''))) return matchAsk(sid, admin, JOIN_KIND, { key: String(key), entry: String(entry), reason }); // 2.117.0
  if (!admin.super) fail('Only a super admin can do this.');
  const k = String(key || ''), e = String(entry || ''), bp = handBp(e);
  if (!LINE_KEY.test(k)) fail('That bank line was not found.');
  if (!bp) fail('That money added by hand was not found.');
  notOwnBp(admin, bp, 'money added by hand on it', 'join a bank line to');
  const prop = asked(k, e), f = await handFacts(sid, society, prop), plan = B.handTiePlan(prop, f);
  if (plan.state !== 'ok') fail(joinWhy(plan));
  const waits = await waitingJoin(sid, k, e);
  if (waits) fail(`This is already waiting for a second admin (To do, Needs your approval, ${waits}). Approve or turn that one down first.`);
  // What else fits is said to the admin who approves: with two lines, or two members, the reason must say why it is this one.
  const { bf, all } = await fitsOf(sid, { key: k }), lines = all.filter((x) => x.entry === e).length, hands = all.filter((x) => x.key === k).length;
  const also = [lines > 1 ? n(lines - 1, 'other bank line fits', 'other bank lines fit') : '', hands > 1 ? n(hands - 1, 'other entry added by hand fits', 'other entries added by hand fit') : ''].filter(Boolean).join(' and ');
  const note = await doubtOf(sid, bf, f.line, bp, f.people);
  return askFix(sid, admin, { kind: JOIN_KIND, key: k, bp, reason,
    data: { key: k, entry: e, before: { d: f.line.d, amount: c2(f.line.in), bal: c2(f.line.bal), desc: String(f.line.desc || '').slice(0, 160) } },
    summary: `Join bank line ${short(k)} (${f.line.d}, ${rand(f.line.in)}) to ${bp}'s ${rand(plan.amount)} added by hand on ${plan.day}. ${[note, also && `${also} too`].filter(Boolean).map((x) => `${x}. `).join('')}No money moves` });
});

/** Approved by a different full admin (fixes.js): everything checked again, and made in one save, once. */
registerFix(JOIN_KIND, { label: 'Join a bank line to money added by hand', run: (sid, admin, society, d) => {
  const k = String((d && d.key) || ''), e = String((d && d.entry) || '');
  if (LINE_KEY.test(k) && OTHER_ENTRY.test(e)) return applyMatch(sid, admin, { key: k, entry: e }); // 2.117.0
  if (!LINE_KEY.test(k) || !handBp(e)) fail('That bank line was not found.');
  return applyTieHand(sid, admin, society, asked(k, e, admin.fix || ''));
} });
