// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.124.0 (the owner's choice from drawings, 31 December 2026): how a member stands, in a word, on Find and on the member page.
//   In a list: one word only when something is wrong (wordOf), and which part of the list they are in (groupOf: Needs Something, All in
//   Order, Left). The server puts a search in the same order before it cuts it at 60 (adminroster.js partOf; a unit test compares).
//   On the member page: the rows of the name card: Contributions, Family Support, Joining Fee, and Membership when they are not on the main list.
// A status is never better than the record: support says "On" only when nothing on the record stops it. The rules are the ones already
// there (waiting.js, holds.js, holdline.js). Plain functions, no page access, so the unit tests check them.
import { rand, fmtDay } from './fmt.js';
import { msOf, holdDay } from './holds.js';
import { GAP_HOURS, saDay } from './holdline.js';
import { mainEntry, waitFor } from './waiting.js';

/** A day as "4 Jan"; the year is said only when it is more than half a year away, so late December does not read "4 Jan 2027". */
export const shortDate = (ms, now = Date.now()) => holdDay(ms, false, Math.abs(ms - now) < 180 * 864e5 ? ms : now);
/** A cellphone as it is said: three digits, three, then four. Anything else as it was typed. */
export const cellWords = (c) => { const d = String(c || '').replace(/\D/g, ''); return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : String(c || ''); };

/* ---------- in a list (one entry of the roster, as adminRoster find sends it) ---------- */
/** The joining fee is late: the member is paused (the same rule as the server's list). */
const late = (e, now) => e.st === 'active' && e.fee !== 'paid' && e.fd > 0 && e.fd < now;
/** Everything wrong, the most important first: [what it is (as the filters are called), the word, the tone]. */
const WRONG = [
  ['dm', 'Main Member Passed Away', 'mut', (e) => !!e.dm],
  ['left', 'Left', 'mut', (e) => e.st === 'left'],
  ['waiting', 'Waiting List', 'mut', (e) => e.st === 'waiting'],
  ['paused', 'Paused', 'bad', late],
  ['hold', 'On Hold', 'bad', (e) => !!e.hold],
  ['fee', 'Fee Not Paid', 'warn', (e) => e.st === 'active' && e.fee !== 'paid'],
  ['nofam', 'No Family List', 'info', (e) => e.st === 'active' && !e.fam],
];
/**
 * The word for one member, or null when all is in order: { key, word, tone }. not: the list they are shown in (a filter), whose own word
 * is not said again on every row; anything else that is wrong still is.
 */
export function wordOf(e, now = Date.now(), not = '') {
  const x = WRONG.find(([key, , , is]) => key !== not && !(not === 'paused' && key === 'fee') && is(e, now));
  return x ? { key: x[0], word: x[1], tone: x[2] } : null;
}
/** The three parts of a search, in the order they are shown. */
export const PARTS = Object.freeze([['needs', 'Needs Something'], ['ok', 'All in Order'], ['left', 'Left']]);
export const groupOf = (e, now = Date.now()) => (e.st === 'left' ? 'left' : wordOf(e, now) ? 'needs' : 'ok');
/** "6 people" on their family list. */
export const people = (n) => `${n} ${Number(n) === 1 ? 'person' : 'people'}`;
/** The joining fee's day on a reminder list: "Due 4 Jan", "Was due 28 Dec", or '' without one. */
export const dueLine = (e, now = Date.now()) => (!e.fd ? '' : `${e.fd < now ? 'Was due' : 'Due'} ${shortDate(e.fd, now)}`);
/** The letters in the circle beside a name: the first of the name and of the surname. */
export const initials = (n, s) => [n, s].map((v) => Array.from(String(v || '').trim())[0] || '').join('').toUpperCase();

/* ---------- on the member page (the member's own record) ---------- */
const row = (label, value, tone, sign, small = '') => ({ label, value, tone, sign, small });
const ids = (h) => [h.callId, ...(Array.isArray(h.also) ? h.also : [])].filter(Boolean);
const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || '');
const feeMs = (m) => msOf((m.regFee || {}).due);
const feePaid = (m) => (m.regFee || {}).status === 'paid';
const feeUsed = (soc) => Number((soc || {}).regFee || 0) > 0 && (soc || {}).regFeeLive !== false;
const known = (info) => !!info && Array.isArray(info.owed);
/** What is still to pay of the joining fee once what was sent is counted (the server's owed list), or null when nothing is, or it is not known. */
const feeRest = (info) => (known(info) && info.owed.find((o) => o && o.no === 'REG' && Number(o.amount) > 0)) || null;
/** Money for the joining fee waits for a check (only a full admin's page knows): a payment for it, or the server left the fee out of what is owed. */
const feeSent = (pays, info) => (known(info) && Number(info.regFee) > 0 && !info.owed.some((o) => o && o.no === 'REG')) || (pays || []).some((p) => p.status === 'to-check' && (p.items || []).includes('REG'));

/**
 * The first day support is back after the member's last hold (yyyy-mm-dd), while the 72 hours after it are not over; else ''. The same
 * day as the member's own page (holdtext.js) and the server (rules.holdWindow). A hold the app lifted itself (void) never counts.
 */
export function gapBack(m, now = Date.now()) {
  if (m.onHold && msOf(m.onHold.since)) return '';
  const ends = (Array.isArray(m.holds) ? m.holds : []).filter((h) => h && !h.void && msOf(h.until)).map((h) => Math.max(msOf(h.until), msOf(h.since)));
  if (!ends.length) return '';
  const back = saDay(Math.max(...ends) + GAP_HOURS * 36e5 + 864e5);
  return back > saDay(now) ? back : '';
}
/** Who is supported today: { on, wait, sure, from: the first day of those who wait }. sure: false when the number could be wrong. */
export function supported(m, soc, now = Date.now()) {
  const asked = (p) => !!(p.requestNo || p.rejectedNo || p.nameRejectedNo);
  const list = [...(m.mainDeceasedAt ? [] : [[mainEntry(m), !!(m.mainRequestNo || m.mainRejectedNo || m.mainNameRejectedNo)]]), ...(m.family || []).filter((p) => !p.deceasedAt).map((p) => [p, asked(p)])]
    .map(([p, a]) => ({ w: waitFor(p, soc, now), asked: a }));
  const waits = list.filter((x) => x.w.waiting);
  return { on: list.length - waits.length, wait: waits.length, sure: list.every((x) => x.w.listed && !x.asked), from: waits.map((x) => x.w.from).sort()[0] || '' };
}

/**
 * Family Support. What is on the record is said at once: left, waiting list, a hold, a pause, the 72 hours, the waiting period. Anything that
 * says support is on also needs to know that no contribution is late: info, the server's answer about what they owe (contribRow). On its way:
 * "Checking…"; not read: "Not Known". sees: this admin may see it (full admins). Without it only "No Hold" is said, and what that leaves open.
 */
export function supportRow(m, soc, { now = Date.now(), pays = [], sees = false, info } = {}) {
  const say = (...a) => row('Family Support', ...a), day = (d) => shortDate(Date.parse(d + 'T12:00:00+02:00'), now);
  if (m.status === 'left') return say('Stopped', 'bad', 'stop', 'A death while they are away is not supported.');
  if (m.status === 'waiting') return say('Not On Yet', 'wait', 'clock', 'It starts after they are on the main list.');
  if (m.onHold) return say('On Hold', 'bad', 'stop', `${msOf(m.onHold.since) ? `Since ${shortDate(msOf(m.onHold.since), now)}. ` : ''}${and(ids(m.onHold)) || 'A contribution'} not paid.`);
  if (feeUsed(soc) && !feePaid(m)) {
    if (feeMs(m) && feeMs(m) < now) return say('Paused', 'bad', 'stop', feeSent(pays, info) && known(info) && !feeRest(info) ? 'Until the joining fee they sent is checked.' : 'Until the joining fee is paid and an admin confirms it.');
    return say('Not On Yet', 'wait', 'clock', 'It starts when an admin confirms the joining fee.');
  }
  const c = sees ? contribRow(m, info, now) : null;
  if (c && c.late) return say('At Risk', 'owe', 'warn', 'A contribution was not paid in time. The next check can put support on hold.');
  const s = supported(m, soc, now), gap = gapBack(m, now);
  if (gap) return say('Not Back Yet', 'wait', 'clock', `Back from ${day(!s.on && s.from > gap ? s.from : gap)}, ${GAP_HOURS} hours after the hold ended.`);
  const fam = (m.family || []).filter((p) => !p.deceasedAt).length;
  if (!s.on) return s.wait ? say('Not On Yet', 'wait', 'clock', `Waiting period: supported from ${day(s.from)}.`) : say('No One Left', 'wait', 'info', 'Nobody is on this membership now.');
  // fact: what is known all the same, said in front of it.
  const on = (r, fact = '') => (!c ? say('No Hold', 'mut', 'info', `${fact}Only a full admin sees whether a contribution is late.`)
    : c.busy ? say('Checking…', 'mut', 'clock', fact.trim()) : c.failed ? say('Not Known', 'mut', 'warn', `${fact}What they owe could not load.`) : r);
  const waits = !s.wait ? '' : s.sure ? `The waiting period of ${s.wait === 1 ? 'one person' : `${s.wait} people`} ends ${s.wait === 1 ? '' : 'from '}${day(s.from)}.` : `Someone on the list is in the waiting period until ${day(s.from)}.`;
  if (m.mainDeceasedAt) return on(say('For the Family', 'wait', 'info', `The main member passed away.${s.wait ? ` ${people(s.wait)} still ${s.wait === 1 ? 'waits' : 'wait'}, the first until ${day(s.from)}.` : ''}`), `The main member passed away. ${waits && waits + ' '}`);
  if (s.wait) return on(say(s.sure ? `On for ${s.on} of ${s.on + s.wait}` : 'Not for Everyone', 'wait', 'clock', waits), waits + ' ');
  if (!fam) return on(say('Main Member Only', 'wait', 'info', 'No one is on the family list yet.'), 'No one is on the family list yet. ');
  return on(say('On', 'ok', 'check', `The main member and ${people(fam)}.`));
}

/**
 * Joining Fee. A payment sent and not checked yet is never "Paid", and when it is less than the fee the rest is said: "Owes R20". info: the
 * server's answer about what they owe (contribRow), when it is here.
 */
export function feeRow(m, soc, { now = Date.now(), pays = [], info } = {}) {
  const say = (...a) => row('Joining Fee', ...a), due = feeMs(m), over = m.status === 'active' && due > 0 && due < now;
  if (feePaid(m)) return say('Paid', 'ok', 'check');
  const paused = over ? 'The membership is paused until an admin confirms it.' : '';
  const when = m.status === 'active' && due ? `${over ? 'Was due' : 'Due'} ${shortDate(due, now)}.` : '', rest = feeRest(info), sent = feeSent(pays, info);
  if (rest && (sent || Number(rest.part) > 0)) {
    const wait = Number(rest.sent || 0), had = Number(rest.part || 0) - wait;
    return say(`Owes ${rand(rest.amount)}`, over ? 'bad' : 'owe', over ? 'warn' : 'clock', [had > 0.004 && `${rand(had)} already paid.`, wait > 0 ? `${rand(wait)} sent, waiting for a check.` : sent && 'A payment waits for a check.', when, over && 'The membership is paused until it is all paid and confirmed.'].filter(Boolean).join(' '));
  }
  if (sent) return say('Waiting for a Check', over ? 'bad' : 'wait', 'clock', paused || 'An admin still has to confirm what they sent.');
  return say('Not Paid', over ? 'bad' : 'owe', over ? 'warn' : 'clock', [when, paused].filter(Boolean).join(' '));
}

/**
 * Contributions, from the server's answer (adminOwed, the same one Record a payment uses): undefined while it is on its way (quiet, never
 * "paid"), null when it could not be read. What a payment waiting for a check covers is left out of what is owed there, so it is said here:
 * "All Paid" is only for money an admin has confirmed. { …row, late }: late, something was not paid in time: past its time and owed, or paid for
 * only by money sent after that and not checked yet, for which the next hold check still puts them on hold (info.holdNext, the server's rule).
 */
export function contribRow(m, info, now = Date.now()) {
  const say = (...a) => row('Contributions', ...a), none = { late: false };
  if (info === undefined) return { ...say('Checking…', 'mut', 'clock'), ...none, busy: true };
  if (!known(info)) return { ...say('Could Not Load', 'mut', 'warn', 'What they owe is not known now.'), ...none, failed: true };
  const owed = info.owed.filter((o) => o && o.no !== 'REG' && Number(o.amount) > 0), held = m.onHold ? ids(m.onHold) : [];
  const endOf = (o) => Math.max(msOf(o.due), msOf(((m.extra || {})[o.no] || {}).until), msOf(((m.arrears || {})[o.no] || {}).extraUntil));
  // Kept owing from a closed contribution is late too, unless it still has extra time (the server's rules.arrearsLate).
  const isLate = (o) => held.includes(o.no) || (endOf(o) ? endOf(o) < now : !!(m.arrears || {})[o.no]);
  const sent = (Array.isArray(info.waiting) ? info.waiting : []).filter((w) => w && Number(w.amount) > 0 && (w.items || []).some((i) => i !== 'REG'));
  const waits = !sent.length ? '' : `${rand(sent.reduce((t, w) => t + Number(w.amount), 0))} sent, waiting for a check.`, next = m.onHold ? '' : String(info.holdNext || '');
  if (owed.length) {
    const old = owed.filter(isLate), first = (old.length ? old : owed).map(endOf).filter(Boolean).sort((a, b) => a - b)[0];
    const when = !first ? '' : old.length ? `, late since ${shortDate(first, now)}` : `, due ${fmtDay(new Date(first), 'en-ZA', new Date(now))}`;
    return { ...say(`Owes ${rand(owed.reduce((t, o) => t + Number(o.amount), 0))}`, old.length ? 'bad' : 'owe', old.length ? 'warn' : 'clock', `${and(owed.map((o) => String(o.no)))}${when}${waits ? `. ${waits}` : ''}`), late: old.length > 0 || !!next };
  }
  // Money sent for a contribution (not only paid ahead) is what covers it, and nobody has checked it yet.
  const said = waits.replace(', waiting for a check', ' and not confirmed yet');
  if (next) return { ...say('Waiting for a Check', 'owe', 'warn', `${said} ${next} was not paid in time.`.trim()), late: true };
  if (sent.some((w) => (w.items || []).some((i) => i !== 'REG' && !/^ADV/.test(i)))) return { ...say('Waiting for a Check', 'wait', 'clock', said), ...none };
  const ahead = Number(info.credit || 0) > 0 ? `${rand(info.credit)} paid ahead.` : '';
  return { ...say('All Paid', 'ok', 'check', [ahead, waits].filter(Boolean).join(' ')), ...none };
}

/** Membership: only for someone who is not on the main list. */
export function memberRow(m, now = Date.now()) {
  if (m.status === 'left') return row('Membership', 'Left', 'bad', 'info', `${msOf(m.leftAt) ? `On ${shortDate(msOf(m.leftAt), now)}` : ''}${m.leftReason ? `${msOf(m.leftAt) ? ': ' : ''}${m.leftReason}` : ''}`);
  return m.status === 'waiting' ? row('Membership', 'Waiting List', 'wait', 'clock', 'Not on the main list yet.') : null;
}
