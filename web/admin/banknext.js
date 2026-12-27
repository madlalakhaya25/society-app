// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-12a), Bank and app: "Do next". The page used to open with the numbers and six closed headings, so an admin had to open each
// one to find what mattered. Now everything to fix on this statement is one list, the largest effect on the two sides first: what to do and
// the amount, then who, when and how sure. Tapping a row shows the line, who it most likely is and who else it could be (the server's own
// matching, lib/rowfit.js), what its button does ("If you do this", lib/bankeffect.js), and the same buttons as before.
// This file decides the order and the words; it is pure (tests/unit/banknext.test.mjs). bankgap.js draws the page and wires the buttons.
// "By kind" (bankgap.js) is the same list under its headings, with the tick boxes to do several at once.
import { esc, R } from './format.js';
import { day } from './bankfix.js';
import { HINTS } from './bankplaces.js';

/** Cents as an admin reads them in a sentence: "R300", "R12.50". */
export const rs = (c) => R(Math.abs(Math.round(Number(c) || 0)) / 100);
/** "6 Jan" (the year is in the opened part). */
export const shortDay = (d) => day(d).replace(/ \d{4}$/, '');
/** A statement's dates: "1 Jan to 31 Jan 2026"; both years when they differ. */
export const spanWords = (from, to) => `${String(from).slice(0, 4) === String(to).slice(0, 4) ? shortDay(from) : day(from)} to ${day(to)}`;
const nw = (t) => `<span class="nw">${esc(t)}</span>`;

/** What to do with a row, and how much, first on its row. a: the amount in words. */
const DO = Object.freeze({
  waiting: (a) => `Confirm ${a}`, unrecorded: (a) => `Record ${a}`, unknown: (a) => `Find who paid ${a}`, joinFees: (a) => `Sort out ${a} of joining fees`, certain: (a) => `Match ${a}`, likely: (a) => `Match ${a}`,
  notSeen: (a) => `Look for ${a} in the bank`, undone: (a) => `${a} was undone, but it came`, outBank: (a) => `Write down ${a} money out`, outApp: (a) => `Check ${a} money out`, differs: (a) => `Put the amount of ${a} right`,
  dateFar: (a) => `Check the date of ${a}`, notSaved: () => 'Upload this statement again',
});
/** The last word of the grey line, when the row is not about how sure it is. */
const WORD = Object.freeze({ unknown: 'ask who paid', joinFees: 'ask the members', notSeen: 'no bank line found', undone: 'open it to see', outBank: 'not in the app yet', outApp: 'no bank line found', dateFar: 'the dates are far apart', notSaved: 'its lines were not kept' });

/** 2.109.0: "Tied, but the amounts differ" where no top-up is due: the difference was added by hand, or the payment is on two lines. */
const GIVEN = Object.freeze({ given: (a) => `The rest of ${a} was given`, ties: (a) => `Look at the bank lines of ${a}` });
/** What a row moves on the two sides (cents): what the bank has more, less what the app has more. */
const net = (x) => (x.bank == null && x.app == null ? Number(x.amount) || 0 : (Number(x.bank) || 0) - (Number(x.app) || 0));
/** A name a row keeps when the page is drawn again: its lines and payments. */
const keyOfRow = (gid, keys, nos) => [gid === 'certain' || gid === 'likely' ? 'tie' : 'row', ...keys, ...nos].join('|');

/**
 * Everything to do on one statement, in one list (pure), the largest effect first, then the largest amount, then the oldest. groups: the
 * server's groups; ties: the sure and likely ones, [{ t, i (its place in the likely list, or -1) }]. A bank line and the payment it looks
 * like are one row, and count once: only what the two sides really move. Returns [{ key, gid, code ('gid:i'; '' for a tie), x, t, i, amount, effect, bps, d, title, word }].
 */
export function nextList(groups, ties) {
  const out = [], rowBy = new Map(), apart = new Set(), inTie = new Set((ties || []).flatMap(({ t }) => [...t.keys, ...t.payNos]));
  for (const g of groups || []) {
    if (!g.fix) continue;
    for (const x of g.rows) for (const id of [...x.keys, ...(x.refs || [])]) if (!rowBy.has(id)) rowBy.set(id, x);
    if (g.id === 'certain' || g.id === 'likely') continue;
    g.rows.forEach((x) => apart.add(x));
    // A line and a payment that one match (Claude's, or from the money check) would put together are that match, not two more rows.
    g.rows.forEach((x, i) => [...x.keys, ...(x.refs || [])].every((id) => inTie.has(id)) || out.push({ key: keyOfRow(g.id, x.keys, x.refs || []), gid: g.id, code: `${g.id}:${i}`, x, amount: Math.abs(Number(x.amount) || 0), effect: Math.abs(net(x)) || (x.join ? Math.abs(Number(x.amount) || 0) : 0), bps: x.bp ? [x.bp] : [], d: x.d }));
  }
  for (const { t, i } of ties || []) {
    const rows = [...new Set([...t.keys, ...t.payNos].map((id) => rowBy.get(id)).filter(Boolean))], first = rows.find((r) => r.keys.length) || rows[0] || {};
    out.push({ key: keyOfRow('likely', t.keys, t.payNos), gid: t.tier === 'certain' ? 'certain' : 'likely', code: '', x: first, t, i, amount: Math.abs(Number(t.bank) || 0), effect: Math.abs(rows.reduce((s, r) => s + (apart.has(r) ? 0 : net(r)), 0)) + rows.reduce((s, r) => s + (apart.has(r) ? Math.abs(net(r)) : 0), 0), bps: t.bps || [...new Set(rows.map((r) => r.bp).filter(Boolean))], d: first.d || '' });
  }
  return out.sort((a, b) => b.effect - a.effect || b.amount - a.amount || (a.d < b.d ? -1 : a.d > b.d ? 1 : 0))
    .map((it) => ({ ...it, title: ((it.gid === 'differs' && GIVEN[it.x.given]) || DO[it.gid] || ((a) => `Look at ${a}`))(rs(it.amount)), word: wordOf(it) }));
}
/** "sure", "likely", or what is the matter: said only from what the server worked out. */
function wordOf({ gid, x, t }) {
  if ((t || x).shut) return 'its month is closed'; // 2.107.0
  if (t) return t.waiting ? '' : gid === 'certain' ? 'sure' : t.strong ? 'likely' : 'check it first';
  if (gid === 'differs') return `${rs(net(x))} more in the ${net(x) > 0 ? 'bank' : 'app'}`;
  if (x.fit && ['waiting', 'unrecorded'].includes(gid)) return x.fit.sure;
  return WORD[gid] || '';
}

/** The amber words on a closed row: the hint of the line, and a match another admin already asked for. */
const chips = ({ x, t }) => [HINTS[x.hint] && !t ? `<span class="chip warn">${esc(HINTS[x.hint][0])}</span>` : '', t && t.waiting ? `<span class="apchip wait">${esc(t.waiting)}</span>` : ''].join('');
/** One row, closed: what to do and the amount; who, when and how sure; body: what it opens to. */
export function nextRowHtml(it, body, open = false) {
  const who = it.x.join && !it.t ? it.x.join.name : it.bps.length > 2 ? `${it.bps.length} members` : it.bps.join(', '), sub = [who, it.d ? shortDay(it.d) : '', it.word].filter(Boolean), c = chips(it);
  return `<details class="acc req bxnext" data-fold="${esc(it.key)}"${open ? ' open' : ''}><summary><span class="srq"><span class="srqh"><b>${esc(it.title)}</b></span><small class="srqs"><span>${sub.map(nw).join(' · ')}</span>${c}</small></span></summary>${body}</details>`;
}

/** Who it most likely is, and who else it could be: a name or two in bold, and in small what agrees. */
function fitHtml(it) {
  const f = it.t ? it.t.fit : it.x.fit, also = (it.t ? it.t.also : it.x.also) || [], out = [];
  const line = (what, who, why) => `<p class="nxfit"><span>${what}</span> <b>${who}</b>${why ? `<small>${esc(why)}</small>` : ''}</p>`;
  if (f && f.bps.length) out.push(line('Most likely', f.bps.map(nw).join(', '), f.text || (it.t && it.t.why ? `${it.t.why}.` : '')));
  else if (it.t && it.bps.length) out.push(line('Most likely', it.bps.map(nw).join(', '), it.t.why ? `${it.t.why}.` : ''));
  for (const a of also) out.push(line('Also possible', `${nw(a.bp)}${a.no && it.t ? ` · ${nw(a.no)}` : ''}`, a.text));
  return out.join('');
}
/** What the row is about: its bank line, or what the app has. The bank's own words under it (an admin compares them with the slip). */
function lineOf(it) {
  const { x, t } = it, inBank = x.keys && x.keys.length > 0, n = t ? t.keys.length : 1;
  if (x.join && !t) return `<p class="nxline">${esc(x.why || '')}</p>`;
  if (!x.d) return `<p class="nxline">${esc(x.why || '')}</p>`;
  const what = inBank ? (n > 1 ? `${n} bank lines, the first` : 'Bank line') : 'In the app', ref = t ? t.payNos : x.refs || [];
  return `<p class="nxline">${what} ${nw(shortDay(x.d))} · ${rs(it.amount)} ${Number(x.amount) < 0 ? 'out' : 'in'}${x.desc ? `<small>${esc(x.desc)}</small>` : ''}${ref.length ? `<small>${ref.length > 1 ? 'Payments' : 'Number'} ${ref.map(nw).join(', ')}</small>` : ''}</p>`;
}
/**
 * The opened row as a card (the owner's drawing): the line, who it most likely is and who else, "If you do this", the buttons, and the
 * rest of what is known folded under them. more: { warn: the hint's words, btns, facts, todo } (HTML from bankgap.js); eff: there is an
 * effect to ask the server for (the box fills in when the row is opened, and is not there when the server does not know).
 */
export function nextCard(it, { warn = '', btns = '', facts = '', todo = '', eff = false } = {}) {
  return `<div class="card nxcard"><h2>${esc(`${rs(it.amount)}${it.d ? ` on ${shortDay(it.d)}` : ''}`)}</h2>${lineOf(it)}${fitHtml(it)}${warn}${eff ? `<div class="nxeff" data-nxeff="${esc(it.key)}" role="status"></div>` : ''}
    ${btns}${todo ? `<p class="muted bxtodo">${esc(todo)}</p>` : ''}${facts ? `<details class="mhow"><summary>All the details</summary><div class="fix">${facts}</div></details>` : ''}</div>`;
}

/** What to ask the server for "If you do this" of a row (lib/bankeffect.js), or null: the row's main button is a choice, not one thing. */
export function effectAsk(it, me = {}) {
  const { gid, x, t } = it;
  if ((t || x).shut) return null; // 2.107.0: a closed month holds it, so nothing will be done
  const pays = (x.refs || []).filter((n) => /^P-\d{4,6}$/.test(n));
  if (t) return t.waiting || t.copy ? null : { kind: 'tie', keys: t.keys, nos: t.payNos };
  if (gid === 'unrecorded') return x.keys.length === 1 && x.line && x.bp ? { kind: 'record', key: x.keys[0], bp: x.bp } : null;
  if (gid === 'waiting') return pays.length === 1 ? { kind: 'confirm', key: x.keys.length === 1 ? x.keys[0] : '', nos: pays } : null;
  if (gid === 'dateFar') return me.super && pays.length === 1 && x.keys.length === 1 && x.bankDay && x.bankDay !== x.paidOn ? { kind: 'date', key: x.keys[0], nos: pays } : null;
  return null;
}
/** When it counts, under the box: a different admin still says yes to a payment recorded here and to a match an admin sends. */
export const effectFoot = (it, alone = false) => (it.gid === 'unrecorded' ? (alone ? 'It counts once it is confirmed in To do.' : 'It counts once a different admin confirms it.') : it.gid === 'likely' ? 'It counts once a different admin approves it.' : '');
/** "If you do this" (pure): the server's answer in words, or '' when it does not know. Rand for the member, cents for the sides. */
export function effectHtml(e, foot = '') {
  if (!e || !e.sides) return '';
  const { before: a, after: b } = e.member || {}, bp = e.member ? nw(e.member.bp) : '', out = [];
  if (e.member) out.push(a.owes === b.owes ? `${bp} owes <b>${R(b.owes)}</b>, as now` : `${bp} owes <b>${R(b.owes)}</b> (was ${R(a.owes)})`);
  if (e.member && a.credit !== b.credit) out.push(`${bp} has <b>${R(b.credit)}</b> paid ahead (was ${R(a.credit)})`);
  if (e.same && e.same.length) out.push(`Nothing changes for ${e.same.map(nw).join(', ')}`);
  const side = (k, what) => (e.sides.before[k] === e.sides.after[k] ? '' : `${what} <b>${rs(e.sides.after[k])}</b> (was ${rs(e.sides.before[k])})`), sides = [side('bankMore', 'The bank has more:'), side('appMore', 'The app has more:')].filter(Boolean);
  out.push(...(sides.length ? sides : ['The two sides stay the same']));
  return `<p class="nxeh">If you do this</p><ul>${out.map((x) => `<li>${x}</li>`).join('')}</ul>${foot ? `<p class="muted">${esc(foot)}</p>` : ''}`;
}

/** The most each side may be, in cents (as the nightly check, lib/nightcheck.js STATEMENT_GAP). */
export const SIDE_MOST = 5000;
export const balanced = (sides) => !!sides && sides.bankMore <= SIDE_MOST && sides.appMore <= SIDE_MOST;
/** The head: both sides, the statement, and one line: balanced, or not yet and what it takes to close the month (2.107.0; closed: the words when it is). st: the statement's HTML (its dates, or the list to choose from). */
export function headHtml(sides, st, left = 0, closed = '') {
  const row = (l, v) => `<div class="urow"><span>${l}</span><b class="bgside${v > SIDE_MOST ? ' stbad' : ''}">${rs(v)}</b></div>`;
  const ok = balanced(sides);
  return `<div class="strows">${row('The bank has more', sides.bankMore)}${row('The app has more', sides.appMore)}</div>${st}
    <p class="msg ${ok || closed ? 'ok' : 'warn'}" id="bg-state">${closed ? esc(closed) : ok ? `Balanced. Each side is R50 or less.${left ? ` ${left} still to tidy up.` : ''}` : `Not balanced yet. To close this month, ${rs(sides.bankMore)} and ${rs(sides.appMore)} must each be R50 or less.`}</p>`;
}
