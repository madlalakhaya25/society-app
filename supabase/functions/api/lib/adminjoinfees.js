// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.101.0, joining fees groups (the rules are in joinfees.js). Full admins only; Claude (the robot) can never see, make or change one.
//   adminJoinFees      the groups, the ones that wait for a second admin, and the free deposits and joining fees that fit. Read only.
//   adminJoinFeesAsk   op make | change | undo: one full admin asks, a different full admin approves (fix kind joinFees, fixes.js; or a super
//                      admin alone while that is switched on). Never with the asker's or the approver's own membership's payment in it.
// Approved, everything is checked again and saved in one transaction: the group (joinGroups/{JF-…}), the mark on each line
// (statementLines, with no payment) and on each payment (joinGroup). Nothing else about a payment, a member or the ledger changes.
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log, notOwnBp, takeNo } from './adminauth.js';
import { askFix, registerFix, fixOnce } from './fixes.js';
import { isOwnBp } from './alone.js';
import { tieFacts, matchNow, waitingTies } from './adminbankgap.js';
import { cashFeeSync } from './admincashfee.js';
import { depositId, handTied } from './banklines.js';
import { movedOffStop } from './linemove.js';
import { codesIn } from './cashbatch.js';
import { cleanGroup, payWhy, lineWhy, heldIn, keptIn, sumOf, sumWords, overWords, GROUP_NO, LAST_DAY } from './joinfees.js';

export const KIND = 'joinFees';
const S = (sid) => `societies/${sid}`;
const ref = (sid, path) => db().doc(`${S(sid)}/${path}`);
const c = (v) => Math.round(Number(v || 0) * 100);
const PAY_FIELDS = ['no', 'bp', 'amount', 'paidOn', 'method', 'status', 'items', 'applied', 'topUpOf', 'topUpOpen', 'topUps', 'joinGroup'];
const short = (k) => String(k).slice(0, 7);

/** Every record the rules read, and why a line is not free (taken(line, mine)). */
async function facts(sid, society) {
  const all = (col, key, q = (x) => x) => ledger.allData(q(db().collection(`${S(sid)}/${col}`)), key, col);
  const [f, pays, groups, asks] = await Promise.all([tieFacts(sid), all('payments', 'no', (q) => ledger.only(q.where('status', '==', 'confirmed'), PAY_FIELDS)), all('joinGroups', 'no'), waitingTies(sid)]);
  const live = (f.batches || []).filter((b) => b && b.status !== 'deleted'), codes = new Set(live.map((b) => b.no));
  const inBatch = new Map(live.flatMap((b) => (b.payNos || []).map((n) => [n, b.no]))), byNo = new Map(pays.map((p) => [p.no, p])), openDep = new Set(f.deposits.filter((d) => d.status === 'open').map((d) => f.depKey.get(d.id))), tie = new Map(f.ties.map((t) => [t.key, t]));
  const taken = (l, mine = '') => {
    const t = tie.get(l.key);
    if (t && t.joinGroup) return t.joinGroup === mine ? '' : `is in ${t.joinGroup} already`;
    if (t) return 'is tied or has a note already';
    if (f.viaDeposit.has(l.key)) return 'is recorded already';
    if (openDep.has(l.key)) return 'is waiting as a bank deposit: link that deposit first';
    if (handTied(l)) return 'is tied to money added by hand';
    if (l.park) return 'is parked: take it off the parked list first';
    if (movedOffStop(l)) return 'had a payment moved off it';
    if (codesIn(l.desc).some((k) => codes.has(k))) return "shows a cash batch's code";
    const s = ((l.suggest || {}).payNos || []).filter((n) => byNo.has(n) && !f.lineNos.has(n));
    return s.length ? `is suggested for ${s.join(' and ')}: tie it, or turn that down first` : '';
  };
  return { f, pays, groups, asks, inBatch, byNo, taken, byKey: new Map(f.lines.map((l) => [l.key, l])), fee: Number((society || {}).regFee || 0) };
}
const asLine = (l) => ({ amount: l.in, desc: l.desc });
const lineRow = (l, fee) => ({ key: l.key, d: l.d, desc: l.desc || '', amount: c(l.in), holds: heldIn(l.in, fee), kept: keptIn(asLine(l), fee) });
const payRow = (p) => ({ no: p.no, bp: p.bp, paidOn: p.paidOn || '', amount: c(p.amount), method: p.method || '' });
/** A group's lines and payments with its sum in words. */
function shown(x, keys, payNos, fee) {
  const ls = keys.map((k) => x.byKey.get(k)).filter(Boolean), ps = payNos.map((n) => x.byNo.get(n)).filter(Boolean), sum = sumOf(ls.map(asLine), ps, fee);
  return { lines: ls.map((l) => lineRow(l, fee)).sort((a, b) => (a.d < b.d ? -1 : 1)), pays: ps.map(payRow).sort((a, b) => (a.no < b.no ? -1 : 1)), sum, words: sumWords(sum), over: overWords(sum) };
}

export const adminJoinFees = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const x = await facts(sid, society), m = await matchNow(sid, x.f), fee = x.fee;
  // What fits but is better tied: a line that names somebody, or a line or payment the app has a match for. It is shown, not ticked.
  const hint = new Map();
  for (const t of [...m.certain, ...m.likely]) { t.keys.forEach((k) => hint.set(k, `Looks like ${t.payNos.join(' and ')}: look in Match first`)); t.payNos.forEach((n) => hint.set(n, 'A bank line looks like it: look in Match first')); }
  for (const [k, w] of m.who) { const bps = [...new Set([...w.bps, ...w.pays, ...w.cells, ...w.names, ...w.mem.map((y) => y.bp)])]; if (bps.length && !hint.has(k)) hint.set(k, `May be from ${bps.slice(0, 3).join(' or ')}: look in Say who paid first`); }
  const asked = (k) => { const w = x.asks.find((a) => a.keys.has(k) || a.payNos.has(k)); return w ? `Already asked by ${w.by || 'an admin'} (${w.no})` : ''; };
  const row = (id, r, own = '') => { const no = asked(id), h = no || own || hint.get(id) || ''; return { ...r, ...(h ? { hint: h } : {}), ...(no ? { off: true } : {}), tick: !h }; };
  const mine = (bp) => (isOwnBp(admin, bp) ? 'Your own membership: a different admin adds it' : '');
  const waiting = (await db().collection(`${S(sid)}/fixes`).where('kind', '==', KIND).where('status', '==', 'to-check').limit(20).get()).docs.map((d) => d.data())
    .map((w) => ({ fix: w.no, by: w.askedBy || '', mine: w.askedByEmail === admin.email, op: w.data.op, no: w.data.no || '', name: w.data.name || '', reason: w.reason || '', ...shown(x, w.data.keys || [], w.data.payNos || [], w.data.fee) }));
  return {
    fee: c(fee), last: LAST_DAY, waiting,
    groups: x.groups.sort((a, b) => (a.no < b.no ? 1 : -1)).slice(0, 50).map((g) => ({ no: g.no, name: g.name, from: g.from, to: g.to, status: g.status, by: g.by || '', at: g.at || null, ...(g.status === 'on' ? shown(x, g.keys || [], g.payNos || [], g.fee) : {}) })),
    free: fee > 0 ? { lines: x.f.lines.filter((l) => !lineWhy(l, { fee, taken: x.taken(l) })).map((l) => row(l.key, lineRow(l, fee))).sort((a, b) => (a.d < b.d ? -1 : 1)),
      pays: x.pays.filter((p) => !p.joinGroup && !payWhy(p, { fee, lineNos: x.f.lineNos, inBatch: x.inBatch })).map((p) => row(p.no, payRow(p), mine(p.bp))).sort((a, b) => (a.paidOn + a.no < b.paidOn + b.no ? -1 : 1)) } : { lines: [], pays: [] },
  };
});

const live = (x, no, rev) => {
  const g = x.groups.find((y) => y.no === no);
  if (!GROUP_NO.test(no) || !g) fail('Unknown joining fees group.');
  if (g.status !== 'on') fail(`${no} was undone already.`);
  if (rev != null && Number(g.rev) !== Number(rev)) fail(`${no} was changed since this was asked. Turn this down and ask again.`);
  return g;
};
/** Why this group cannot be saved now, or '' (every line and payment by the rules). */
function whyNot(t, x, mine) {
  const bad = [...t.keys.map((k) => { const l = x.byKey.get(k), w = lineWhy(l, { fee: t.fee, from: t.from, to: t.to, taken: l ? x.taken(l, mine) : '' }); return w && `The bank line ${l ? `of ${l.d}` : short(k)} ${w}`; }),
    ...t.payNos.map((n) => { const w = payWhy(x.byNo.get(n), { fee: t.fee, from: t.from, to: t.to, lineNos: x.f.lineNos, inBatch: x.inBatch, mine }); return w && `${n} ${w}`; })].filter(Boolean);
  return bad.length ? `${bad.slice(0, 3).join('. ')}${bad.length > 3 ? `. And ${bad.length - 3} more` : ''}. Nothing was changed.` : '';
}
const diff = (a, b) => a.filter((v) => !b.includes(v));

export const adminJoinFeesAsk = onCall(async (req) => {
  const { sid, op, no, reason } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!['make', 'change', 'undo'].includes(op)) fail('Choose make, change or undo.');
  const x = await facts(sid, society), g = op === 'make' ? null : live(x, String(no || '')), was = g || { keys: [], payNos: [] };
  let t;
  if (op === 'undo') t = { name: g.name, from: g.from, to: g.to, fee: g.fee, keys: [], payNos: [] };
  else {
    const y = cleanGroup(req.data);
    if (y.error) fail(y.error);
    t = { ...y, fee: g ? g.fee : x.fee };
    if (!(t.fee > 0)) fail('The society has no joining fee.');
    const why = whyNot(t, x, g ? g.no : '');
    if (why) fail(why);
    const w = x.asks.find((a) => diff(t.keys, was.keys).some((k) => a.keys.has(k)) || diff(t.payNos, was.payNos).some((n) => a.payNos.has(n)));
    if (w) fail(`One of these is already asked by ${w.by || 'an admin'} (${w.no}) and waits for a second admin. Decide that first.`);
  }
  const plus = [...diff(t.keys, was.keys), ...diff(t.payNos, was.payNos)], minus = [...diff(was.keys, t.keys), ...diff(was.payNos, t.payNos)];
  if (g && !plus.length && !minus.length && t.name === g.name && t.from === g.from && t.to === g.to) fail('Nothing was changed.');
  const bps = [...plus, ...minus].map((n) => (x.byNo.get(n) || {}).bp).filter(Boolean);
  for (const b of bps) notOwnBp(admin, b, 'a group with its payment', 'ask for');
  const words = shown(x, t.keys, t.payNos, t.fee).words, list = (l) => l.map((v) => (v[0] === 'L' ? `the ${(x.byKey.get(v) || {}).d || ''} deposit` : v)).slice(0, 5).join(', ') + (l.length > 5 ? ` and ${l.length - 5} more` : '');
  return askFix(sid, admin, { kind: KIND, key: g ? g.no : 'new', bps, reason, data: { op, ...(g ? { no: g.no, rev: g.rev } : {}), ...t },
    summary: `${op === 'undo' ? `Undo ${g.no} "${g.name}": its ${g.keys.length} deposits and ${g.payNos.length} joining fees are free again` : `${g ? `Change ${g.no}` : 'New group'} "${t.name}". ${words}${g && plus.length ? ` In: ${list(plus)}.` : ''}${g && minus.length ? ` Out: ${list(minus)}.` : ''}`} No money moves` });
});

registerFix(KIND, {
  label: 'Joining fees group',
  run: async (sid, admin, society, data) => {
    const x = await facts(sid, society), op = data.op, g0 = op === 'make' ? null : live(x, String(data.no || ''), data.rev);
    const y = op === 'undo' ? { name: g0.name, from: g0.from, to: g0.to, keys: [], payNos: [] } : cleanGroup(data);
    if (y.error) fail(y.error);
    const t = { ...y, fee: Number(data.fee) }, why = whyNot(t, x, g0 ? g0.no : '');
    if (why) fail(`${why} Turn this down and ask again.`);
    const oldKeys = g0 ? g0.keys : [], oldPays = g0 ? g0.payNos : [], keys = [...new Set([...t.keys, ...oldKeys])], nos = [...new Set([...t.payNos, ...oldPays])];
    const deps = await Promise.all(t.keys.map((k) => depositId(x.byKey.get(k))));
    const late = () => fail('A deposit or a payment changed meanwhile: nothing was changed. Turn this down and ask again.');
    const made = await db().runTransaction(async (tx) => {
      const taken = g0 ? null : await takeNo(tx, sid, 'nextJoinGroup', 'JF-', (n) => ref(sid, `joinGroups/${n}`)), no = g0 ? g0.no : taken.no, gRef = ref(sid, `joinGroups/${no}`);
      const snaps = await tx.getAll(gRef, ref(sid, 'private/cashBatchPays'), ...keys.map((k) => ref(sid, `statementLines/${k}`)), ...keys.map((k) => ref(sid, `bankLines/${k}`)), ...nos.map((n) => ref(sid, `payments/${n}`)), ...deps.map((d) => ref(sid, `deposits/${d}`)));
      const [gs, bs, ...rest] = snaps.map((s) => (s.exists ? s.data() : null)), ties = rest.splice(0, keys.length), lines = rest.splice(0, keys.length), pays = rest.splice(0, nos.length);
      if (g0) { if (!gs || gs.status !== 'on' || Number(gs.rev) !== Number(data.rev)) late(); }
      const inBatch = new Map(Object.entries((bs || {}).pays || {})), mine = g0 ? no : '';
      // Every line and payment again, as they are now: still free, or still in this group.
      keys.forEach((k, i) => {
        const had = oldKeys.includes(k), tie = ties[i];
        if (had ? !tie || tie.joinGroup !== no : !!tie) late();
        if (t.keys.includes(k) && (!lines[i] || handTied(lines[i]) || lines[i].park)) late();
      });
      if (rest.some((d) => d && ['assigned', 'set aside', 'open'].includes(d.status))) late();
      nos.forEach((n, i) => {
        const p = pays[i];
        if (oldPays.includes(n) && (!p || p.joinGroup !== no)) late();
        if (t.payNos.includes(n) && payWhy(p, { fee: t.fee, from: t.from, to: t.to, inBatch, mine })) late();
      });
      fixOnce(tx, sid, admin);
      if (taken) taken.save();
      const at = new Date(), who = { by: admin.name, byEmail: admin.email, approvedBy: admin.approvedBy || '', at };
      keys.forEach((k, i) => {
        const l = lines[i], r = ref(sid, `statementLines/${k}`), name = { joinName: t.name, note: `In the joining fees group ${no}: ${t.name}` };
        if (!t.keys.includes(k)) tx.delete(r);
        else if (!oldKeys.includes(k)) tx.create(r, { key: k, d: l.d, desc: l.desc || '', amount: Number(l.in), payNos: [], bp: '', how: 'joinGroup', joinGroup: no, joinFee: t.fee, ...name, ...who });
        else if (g0.name !== t.name) tx.update(r, name);
      });
      nos.forEach((n) => { const on = t.payNos.includes(n); if (on !== oldPays.includes(n)) tx.update(ref(sid, `payments/${n}`), { joinGroup: on ? no : null }); });
      const doc = { name: t.name, from: t.from, to: t.to, keys: t.keys, payNos: t.payNos, status: op === 'undo' ? 'undone' : 'on', rev: Number((gs || {}).rev || 0) + 1 };
      if (g0) tx.update(gRef, { ...doc, edits: [...(gs.edits || []), { ...who, op, was: { name: gs.name, from: gs.from, to: gs.to, keys: gs.keys, payNos: gs.payNos } }].slice(-20) });
      else tx.create(gRef, { no, fee: t.fee, ...doc, ...who, edits: [] });
      const s = shown(x, t.keys, t.payNos, t.fee);
      log(sid, admin, op === 'undo' ? 'Joining fees group undone' : g0 ? 'Joining fees group changed' : 'Joining fees group made', op === 'undo' ? `${no} "${t.name}": ${oldKeys.length} deposits and ${oldPays.length} joining fees are free again` : `${no} "${t.name}": ${s.words} ${t.payNos.join(', ')}`.slice(0, 900), tx);
      return no;
    });
    await cashFeeSync(sid); // the fees kept on its cash lines, while that is switched on (2.100.0)
    return { group: made, lines: t.keys.length, payments: t.payNos.length };
  },
});
