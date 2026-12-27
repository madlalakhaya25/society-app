// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.104.0, "Confirm asks for the bank line" (the owner, 26 Dec 2026; the rule is claim.js bankStop, the lines tiematch.js lineFor). Once
// a saved statement covers a payment's paid date and the 3 days after it, a confirm needs the payment's bank line (lineKey: tied in the
// same save) or a typed reason (noLineWhy: kept on the payment as noLine, and in the log). Used by adminpay.js (every confirm),
// adminrestore.js (a restore with no bank line) and adminhistory.js (the lines the payment card offers).
// The tie made here is the same note as every other (statementLines/{key}); no money moves. Who it takes: elsewhere a person's tie takes two
// full admins. Here the confirm is the second look: the payment (member, amount, date) comes from the member or from the admin who recorded
// it, who may not confirm it (claim.js confirmBlock), and the admin who confirms chooses the line. For a slip the member sent, or while
// "Super admin confirms alone" is on, one admin chooses it, so this way is stricter than a two-admin tie: never a line that names another
// member, never one put back from this payment, held, parked, asked for in a tie that waits, or more than 7 days away; one line, one payment.
// The tie says how it was made (how 'confirm', and alone), a full admin can put it back, and "Ties to look at" checks it (tielook.js).
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { db, fail } from './core.js';
import { bankLineNos } from './banked.js';
import { handTied, HAND_TIED, lineInGroup, inGroup, cents } from './banklines.js';
import { movedOffStop } from './linemove.js';
import { codesIn } from './cashbatch.js';
import { whoOf, lineFor, linesFor } from './tiematch.js';
import { tieFacts, people, freeLines, lineBusy, waitingTies, tieWaiting, matchNow } from './adminbankgap.js';
import { memoryLearnTies } from './adminpayers.js';
import { cashFeeSync } from './admincashfee.js';

const S = (sid) => `societies/${sid}`, LINE_KEY = /^L[0-9a-f]{16}$/;
const ref = (sid, path) => db().doc(`${S(sid)}/${path}`);
/** The lines offered on the card at most. */
const OFFER_MAX = 6;
/** What points at the member strongly enough for the payer memory to learn from a line one admin chose. */
const TEACHES = ['bp', 'payer', 'cell', 'ref'];

/** The reason typed for no bank line, cleaned. */
export const cleanNoLine = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 160);

/**
 * The saved statements that can cover one of these payments: only those whose lines were kept (a statement saved with its dates alone has no line to
 * choose). Saving the dates again (adminSaveStatement) drops the count, so the statement's own record is asked then.
 */
async function statementsFor(sid, ps) {
  const list = (((await ref(sid, 'stats/statements').get()).data() || {}).list || []).filter((s) => ps.some((p) => rules.coveredTo(p, [s])));
  const out = [];
  for (const s of list) if (Number(s.lines) > 0 || Number(((await ref(sid, `bankStatements/${s.from}_${s.to}`).get()).data() || {}).count) > 0) out.push(s);
  return out;
}
/** The last day of the saved statement that covers payment p, or ''. */
export const coveredBy = async (sid, p) => rules.coveredTo(p, await statementsFor(sid, [p]));

const all = (sid, c, key) => ledger.allData(db().collection(`${S(sid)}/${c}`), key, c);
/** The bank records that name payment no: [path], from every deposit and statement line. */
const recordsOf = (no, deposits, ties) => deposits.filter((d) => bankLineNos([d], []).has(no)).map((d) => `deposits/${d.id}`)
  .concat(ties.filter((t) => bankLineNos([], [t]).has(no)).map((t) => `statementLines/${t.key}`));
/** A top-up asked from its first payment's bank line, or from one chosen for it, has its line (topup.js; topUpInTx ties it). */
const topUpLines = (p) => (p.topUpOf && p.topUp ? [...(p.topUp.ties || []).map((t) => t.id), ...(p.topUp.basis === 'chosen' && p.topUp.key ? [p.topUp.key] : [])] : []);

/** Why line key cannot be tied to payment p now, or '' (f: tieFacts; busy: waitingTies). The same refusals as a tie two admins make. */
function notFree(f, p, line, busy) {
  if (!line) return 'That bank line is not saved. Open the payment again and choose its line.';
  if (handTied(line)) return HAND_TIED;
  const tie = f.ties.find((t) => t.key === line.key);
  if (tie) return lineInGroup(tie) || `That bank line is already tied${(tie.payNos || []).length ? ` to ${tie.payNos.join(' and ')}` : ' or has a note'}. Choose another line, or say why there is none.`;
  if (f.viaDeposit.has(line.key)) { const d = f.viaDeposit.get(line.key); return d.status === 'assigned' ? `That bank line was recorded as ${d.payNo}. Choose another line, or say why there is none.` : 'That bank line was set aside. Choose another line, or say why there is none.'; }
  if (line.park) return 'That bank line is parked in Bank vs app. Take it off the parked list first.';
  if ((line.noAutoWith || []).includes(p.no)) return `That bank line was put back from ${p.no} before. Two admins tie it in Bank and fixes.`;
  const code = codesIn(line.desc).find((k) => (f.batches || []).some((b) => b && b.no === k && b.status !== 'deleted'));
  if (code) return `That bank line is of the cash batch ${code}.`;
  const w = tieWaiting({ keys: [line.key], payNos: [p.no] }, busy);
  return movedOffStop(line) || (w ? `That bank line or ${p.no} is in a tie ${w}. Decide that first.` : '');
}

/**
 * Before the save: is a line needed, and is the chosen one right? Returns null when nothing is asked and none was chosen, else
 * { covered, records (the bank records that name p), line, amountFor (what the amount check compares), ev, facts }. Fails when the chosen line is wrong.
 */
export async function linePre(sid, p, lineKey = '') {
  if (!p) return null;
  const covered = await coveredBy(sid, p);
  if (!covered && !lineKey) return null;
  if (!lineKey) { const [deposits, ties] = await Promise.all([all(sid, 'deposits', 'id'), all(sid, 'statementLines', 'key')]); return { covered, records: recordsOf(p.no, deposits, ties), line: null }; }
  if (!LINE_KEY.test(String(lineKey))) fail('Unknown bank line.');
  const [f, ctx, busy] = await Promise.all([tieFacts(sid), people(sid), waitingTies(sid)]);
  const records = recordsOf(p.no, f.deposits, f.ties);
  // The page chose the line it has already (recorded from it): nothing to tie.
  if (records.includes(`statementLines/${lineKey}`) || (f.viaDeposit.get(lineKey) || {}).payNo === p.no) return { covered, records, line: null };
  if (records.length) fail(`${p.no} already has a bank line. Open the payment again.`);
  if (p.topUpOf) fail(`${p.no} is a top-up: its bank line is the one of ${p.topUpOf}. Tie that line to ${p.topUpOf} in Bank and fixes, reject this top-up and ask again from the line. Or say why there is none.`);
  if (p.joinGroup) fail(inGroup(p, 'choose its line'));
  const line = f.lines.find((l) => l.key === lineKey), bad = notFree(f, p, line, busy);
  if (bad) fail(bad);
  const x = lineFor(p, line, whoOf(line.desc, ctx));
  if (x.why) fail(x.why);
  // R5 more on a cash deposit is the deposit fee; any other difference is asked about, as for a payment recorded from its line (amountStop).
  return { covered, records, line, ev: x.ev, amountFor: x.fit === 'cash' ? null : Number(line.in),
    facts: { days: Math.round(x.days), bank: cents(line.in), app: cents(p.amount), ev: x.ev, cash: x.fit === 'cash' } };
}

/**
 * In the save, before anything is written. pre: linePre. Returns { stop } (what the admin must still say), or { noLine, words (for the
 * log), write(tx, admin, alone) }. The bank records and the chosen line are read again here.
 */
export async function lineInTx(tx, sid, p, pre, noLineWhy = '') {
  const none = { stop: '', noLine: null, words: '', write: () => {} };
  if (!pre) return none;
  if (pre.line) {
    const l = (await tx.get(ref(sid, `bankLines/${pre.line.key}`))).data(), busy = l ? await lineBusy(sid, tx, pre.line, [p.no]) : 'it is not saved any more';
    const bad = busy || (l.park ? 'it is parked in Bank vs app' : '') || movedOffStop(l);
    if (bad) fail(`That bank line is not free any more: ${bad}. Open the payment again.`);
    if (cents(p.amount) !== pre.facts.app) fail('The amount of this payment was changed. Open it again.');
    return { ...none, words: `bank line of ${pre.line.d} (${pre.line.key.slice(0, 7)}) chosen${pre.ev ? '' : ', it names nobody'}`,
      write: (tx2, admin, alone) => tx2.create(ref(sid, `statementLines/${pre.line.key}`), { key: pre.line.key, d: pre.line.d, desc: pre.line.desc, amount: Number(pre.line.in), payNos: [p.no], bp: p.bp || '',
        note: `Chosen by ${admin.name} when confirming ${p.no}`.slice(0, 160), how: 'confirm', facts: pre.facts, by: admin.name, byEmail: admin.email, ...(alone ? { alone: true } : {}), at: new Date() }) };
  }
  const docs = pre.records.length ? await tx.getAll(...pre.records.map((r) => ref(sid, r))) : [];
  const still = docs.filter((d, i) => d.exists && (pre.records[i].startsWith('deposits/') ? bankLineNos([d.data()], []) : bankLineNos([], [{ key: pre.records[i].split('/')[1], ...d.data() }])).has(p.no));
  const stop = rules.bankStop(p, { covered: pre.covered, tiedKeys: [...topUpLines(p), ...still.map((d) => d.id)] });
  if (!stop) return none;
  const why = cleanNoLine(noLineWhy);
  if (!why) return { ...none, stop };
  const short = rules.noLineStop(why);
  if (short) return { ...none, stop: short };
  return { ...none, words: `no bank line on the statement to ${pre.covered}. Why: ${why}`, noLine: (admin) => ({ why, by: admin.name, byEmail: admin.email, to: pre.covered, at: new Date() }) };
}

/** After the answer: the payer memory learns from a line that points at the member, and the deposit fee of a cash line is kept. */
export async function afterLine(sid, p, pre) {
  if (!pre || !pre.line) return;
  if (!p.buddy && TEACHES.includes(pre.ev)) await memoryLearnTies(sid, [{ line: pre.line, bps: [p.bp] }]);
  await cashFeeSync(sid);
}

const WHY = { bp: 'names this member', payer: 'a payer linked to this member', cell: "has the member's cellphone number", ref: 'has the reference on the slip', memory: 'this payer paid for this member before',
  name: "has the member's name", cells: 'has a cellphone number several members share', family: 'this payer also pays for this member' };
/**
 * For the payment card (adminhistory.js): what the confirm will ask of payment p, or null when it asks nothing: { stop, to, topUp?, lines: [{ key,
 * d, amount, desc, says }] }, the free lines of its amount within 3 days, best first. Full admins only: a line's words are shown.
 */
export async function lineAsk(sid, p) {
  const pre = p && p.status === 'to-check' ? await linePre(sid, p) : null;
  if (!pre) return null;
  const stop = rules.bankStop(p, { covered: pre.covered, tiedKeys: [...topUpLines(p), ...pre.records] });
  if (!stop) return null;
  if (p.topUpOf || p.joinGroup) return { stop, to: pre.covered, topUp: true, lines: [] };
  const [f, ctx, busy] = await Promise.all([tieFacts(sid), people(sid), waitingTies(sid)]);
  const rows = linesFor(p, freeLines(f).filter((l) => !notFree(f, p, l, busy)), ctx).slice(0, OFFER_MAX);
  return { stop, to: pre.covered, lines: rows.map((x) => ({ key: x.line.key, d: x.line.d, amount: Number(x.line.in), desc: x.line.desc || '',
    says: `${WHY[x.ev] || 'names nobody'}${x.fit === 'cash' ? ', R5 more (the cash deposit fee)' : ''}` })) };
}
/**
 * For "Confirm the N on the statement": what each of these waiting payments needs, { [no]: { stop, key? } }, only the ones that are asked. key:
 * the line the statement check itself matched it to (the match that marked it "in the bank"), when that line is free, points at the
 * member, is of the same amount and at most 3 days away. Without a key the admin opens the payment and chooses.
 */
export async function linesAsked(sid, ps) {
  const waits = ps.filter((p) => p && p.status === 'to-check'), out = {};
  const saved = await statementsFor(sid, waits), covered = new Map(waits.map((p) => [p.no, rules.coveredTo(p, saved)]));
  const some = waits.filter((p) => covered.get(p.no));
  if (!some.length) return out;
  const [f, busy, ctx] = await Promise.all([tieFacts(sid), waitingTies(sid), people(sid)]);
  const m = await matchNow(sid, f), found = new Map(m.waiting.flatMap((w) => w.nos.map((n) => [n, w.key])));
  for (const p of some) {
    const stop = rules.bankStop(p, { covered: covered.get(p.no), tiedKeys: [...topUpLines(p), ...recordsOf(p.no, f.deposits, f.ties)] });
    if (!stop) continue;
    const line = f.lines.find((l) => l.key === found.get(p.no));
    const x = line && !p.topUpOf && !p.joinGroup && !notFree(f, p, line, busy) ? linesFor(p, [line], ctx)[0] : null;
    out[p.no] = { stop, ...(x && TEACHES.includes(x.ev) && x.fit !== 'near' ? { key: line.key } : {}) };
  }
  return out;
}
