// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.14 (the hands-on review of the member page, 23 Dec 2026): small rules the member page follows, as plain functions with no
// page access, so the unit tests check them (tests/unit/memberux.test.mjs). app.js puts the words in the member's language.

import { daysBetween, today } from './waiting.js';

/**
 * 2.97.0, My family: the bar of a waiting period. w: what waitFor says of the person (waiting.js, the server's own rule, so the dates are
 * never worked out here). { start (the day the wait counts from), from, left (days to go), pct (how much of the wait has passed) }, or
 * null when nobody waits. The day supported from is the first day with support, so on the day before it one day is left.
 */
export function waitBar(w, day = today()) {
  if (!w || !w.waiting) return null;
  const start = w.back || w.counted, all = daysBetween(start, w.from), left = daysBetween(day, w.from);
  if (!(all > 0) || !(left > 0)) return null;
  return { start, from: w.from, left, pct: Math.round(Math.min(Math.max((all - left) / all, 0), 1) * 1000) / 10 };
}

/** The kinds of file the server takes as a proof (member.js FILE_TYPES). */
export const PROOF_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
/** Photos of these kinds are made smaller on the phone before they are sent (app.js readFile), so their size never matters. */
const SHRINKS = /^image\/(jpeg|png|webp)$/;
const MB = 1024 * 1024;
/**
 * The most a file may be, as the server checks it (member.js MAX_PAY_BYTES, MAX_CERT_BYTES): a slip 3 MB (Pay, and the buddy page),
 * a death certificate or a bank letter 8 MB (Report a death, and a letter added later on Your requests).
 */
export const PROOF_MAX = { pay: 3 * MB, bud: 3 * MB, rep: 8 * MB, bank: 8 * MB, rql: 8 * MB };
/**
 * What is wrong with a file as soon as it is chosen (before, only when Send was tapped, after a large PDF was sent in full):
 * 'type' (not a photo or a PDF), 'size' (larger than the server takes), or '' when it can be used.
 */
export function proofProblem(f, form) {
  if (!f || !PROOF_TYPES.includes(String(f.type || ''))) return 'type';
  if (!SHRINKS.test(f.type) && Number(f.size || 0) > (PROOF_MAX[form] || PROOF_MAX.pay)) return 'size';
  return '';
}

/**
 * An amount typed by a member. The app writes thousands with a comma ("R1,500"), so "1,500" and "1 500" are fifteen hundred; a comma
 * before one or two digits is a decimal comma ("75,50" is R75.50), as before. 0 for nothing typed.
 */
export function readAmount(s) {
  let v = String(s ?? '').replace(/[Rr\s\u00a0\u202f]/g, '');
  v = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(v) ? v.replace(/,/g, '') : v.replace(',', '.');
  return Number(v.replace(/[^\d.]/g, ''));
}

/** More than this many contributions in one payment is asked about once (a question, never a stop: the owner, 23 Dec 2026). */
export const ASK_ABOVE = 7;
/** Is the amount typed so large that Pay asks "You typed R5,000. Is that right?": more than 7 contributions and more than was asked. */
export const askBig = (amount, asked, levy) => Number(levy) > 0 && amount > ASK_ABOVE * levy && amount > Number(asked || 0) + 0.004;

/**
 * Pay's big line at the top of step 1 (the owner, 23 Dec 2026): 'owe' ("You owe R75"), 'pay' ("Pay R100": what is owed with the
 * help or the R5 ticked, the parts listed under it), 'help' ("Help R20": owing nothing, Pay is only for the help), or '' (none).
 */
export function payBigLine({ owed, extra, helpOnly }) {
  if (owed > 0.004) return extra > 0.004 ? 'pay' : 'owe';
  return helpOnly && extra > 0.004 ? 'help' : '';
}

/**
 * 2.127.0: what to pay in cash at a bank or ATM: everything asked for on Pay (owed, and the help ticked) and the cash deposit fee once, however much
 * is owed. 0: nothing to say, because the fee would not be one: nothing owed, one contribution of several (the R5 would go to the next one), or the
 * R5 for the boost pot ticked (with both, the money over becomes money paid ahead). The server's own plan (a unit test compares).
 */
export const cashPay = ({ owed, help = 0, pot = 0, one = 0, fee }) => (Number(owed) > 0.004 && !(pot > 0) && !(one > 0) ? Math.round((Number(owed) + help + fee) * 100) / 100 : 0);

/**
 * 2.62.0 (a question, never a stop, like askBig): the amount typed is what is owed (owed: with the R5 if ticked) plus the help asked
 * for one or more families (asks: [{ no, amount }]) while no help is ticked, so the member may have meant it as help. Returns the
 * request numbers to tick, or null: no match, nothing more than what is owed, or more than one way to make it (then nothing is
 * guessed: money never goes to a family the member did not choose).
 */
export function helpMatch({ amount, owed = 0, asks = [] }) {
  const a = Math.round(Number(amount) * 100), base = Math.round(Number(owed || 0) * 100), list = (asks || []).slice(0, 6);
  if (!(a > base) || !list.length) return null;
  const hits = [];
  for (let k = 1; k < (1 << list.length); k++) {
    const pick = list.filter((_, i) => k & (1 << i));
    if (pick.reduce((t, x) => t + Math.round(Number(x.amount) * 100), 0) === a - base) hits.push(pick.map((x) => x.no));
  }
  return hits.length === 1 ? hits[0] : null;
}

/** Home's button for Help to finish: "Give R20" when the member owes nothing; owing, "Add it to a payment" (what is owed comes first). */
export const helpButton = (owes) => (owes ? 'add' : 'give');

/**
 * A translated sentence with "R{amount}" in it, split so only "R75" is shown big: [before, after]. The words joined to it stay with
 * the small words (isiZulu "Ukweleta u-" and "R75", 2.55.14; before, "u-R75" was big). null when there is no R{amount}.
 */
export function bigSplit(tpl) {
  const s = String(tpl || ''), i = s.indexOf('R{amount}');
  return i < 0 ? null : [s.slice(0, i), s.slice(i + 'R{amount}'.length)];
}

/** The English short day and month names a date is written with (fmt.js, "Sun, 27 Dec"). */
export const DATE_WORDS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WORDS_RE = new RegExp(`\\b(${DATE_WORDS.join('|')})\\b`, 'g');
/**
 * A date in the member's language (2.55.14): phones that do not know isiZulu, isiXhosa, Sesotho or Setswana dates wrote "Sun, 27
 * Dec" inside a translated sentence, so the day and month names come from the language files instead. word(englishName) -> its name.
 */
export const dateWords = (s, word) => String(s || '').replace(WORDS_RE, (w) => word(w) || w);

/** Which owed rows say when they are due: the one due next, and (2.55.14) every row already late ("was due Tue, 22 Dec"). */
export const rowDated = ({ no, dueMs }, dated, now) => no === dated || (dueMs > 0 && dueMs < now);

/** Who a contribution (L-…) was for, from the lists the page has read ([{ id or no, person }]); '' when it is not known. */
export function callPerson(id, ...lists) {
  for (const l of lists) { const c = (l || []).find((x) => x && (x.id || x.no) === id); if (c && c.person) return c.person; }
  return '';
}

/**
 * 2.104.0 (the owner, 27 Dec 2026): Help to finish given from money paid ahead, as rows of Your payments. log: the member's credit lines
 * (reads.js memberCreditLine; fromAhead only on these gifts, so one that came with a payment is never shown twice).
 */
export function giftRows(log) {
  const rows = (log || []).filter((c) => c && c.fromAhead && c.amount < 0).map((c) => ({ no: (/(L-\d+)$/.exec(c.reason) || ['', ''])[1], amount: Math.abs(c.amount), at: c.at })).filter((g) => g.no);
  // 2.118.0: a part moved to another family (helpMoves): less for the first one, and a row of its own for the other, with where it came from.
  const moves = helpMoves(log);
  return lessMoved(rows.concat(moves.map((x) => ({ no: x.to, amount: x.amount, at: x.at, from: x.from }))), moves).filter((g) => g.amount > 0);
}
/**
 * 2.118.0: help an admin moved to another family (the server's movehelp.js): [{ from: 'L-…', to: 'L-…', amount, at }], the same two families once.
 * pay: only the help that came with that payment; without it, only help from money paid ahead. The line of the other family is the same money.
 */
export function helpMoves(log, pay = '') {
  const out = [];
  for (const c of log || []) {
    const [, from, to] = /^Help moved: (L-\d+) to (L-\d+)$/.exec((c && c.reason) || '') || [];
    if (!to || !(c.amount > 0) || (c.pay || '') !== pay) continue;
    const had = out.find((x) => x.from === from && x.to === to);
    if (had) Object.assign(had, { amount: cent(had.amount + c.amount), at: c.at }); else out.push({ from, to, amount: c.amount, at: c.at });
  }
  return out;
}
const cent = (n) => Math.round(n * 100) / 100;
/** 2.118.0: rows ([{ no or call: 'L-…', amount }]) without what was moved away from each family. */
export function lessMoved(rows, moves) {
  const left = {}; for (const x of moves) left[x.from] = cent((left[x.from] || 0) + x.amount);
  return rows.map((g) => { const id = g.no || g.call, off = Math.min(left[id] || 0, g.amount); if (!(off > 0)) return g; left[id] = cent(left[id] - off); return { ...g, amount: cent(g.amount - off) }; });
}
/**
 * 2.105.0 (the owner, 27 Dec 2026): the families a payment helps, each with its amount: [{ amount, call: 'L-…', person }]. fams: memberBoost
 * 'families' ([{ no: 'C-…', call, person }]). Once confirmed or undone, what was given (applied.helps, or one family in applied.boost
 * before 2.62.0); else what the member sent it for (plan). One that got nothing is left out (that money stayed paid ahead). amount 0: not known.
 */
export function payHelps(p, fams) {
  const nos = [p.boost, ...(Array.isArray(p.helps) ? p.helps : [])].filter(Boolean), given = ['confirmed', 'undone'].includes(p.status) && p.applied, from = given || p.plan || {};
  const map = from.helps || (from.boost !== undefined && nos.length < 2 ? { [nos[0] || '']: from.boost } : null);
  const rows = map ? Object.entries(map).map(([no, a]) => ({ no, amount: Number(a) || 0 })).filter((x) => x.amount > 0) : nos.map((no) => ({ no, amount: 0 }));
  return rows.map(({ no, amount }) => { const f = (fams || []).find((x) => x && x.no === no) || {}; return { amount, call: f.call || '', person: f.person || '' }; });
}
/**
 * 2.104.0: where early help kept from payment no went: [{ no: 'L-…', amount }]. Early help is kept from a payment and given later: the credit
 * lines then say "Early help used: P-…" (one for each payment) and, at the same moment, "Help to finish: L-…". It is shown on that
 * payment's row, never as a row of its own: the money would look given twice.
 */
export function earlyGifts(log, no) {
  const out = [], at = (c) => (c.at && c.at.toMillis ? c.at.toMillis() : Number(c.at) || 0);
  let used = [];
  for (const c of log || []) {
    const [, pay] = /^Early help used: (P-\d+)$/.exec(c.reason) || [], [, id] = /^Help to finish: (L-\d+)$/.exec(c.reason) || [];
    if (pay && c.amount > 0) { used = used.filter((u) => u.at === at(c)).concat({ pay, amount: c.amount, at: at(c) }); continue; }
    if (id && c.amount < 0 && !c.fromAhead) for (const u of used.filter((x) => x.pay === no && x.at === at(c))) {
      const had = out.find((g) => g.no === id); // 2.110.0: more of it given to the same family later is one amount
      if (had) had.amount = Math.round((had.amount + u.amount) * 100) / 100; else out.push({ no: id, amount: u.amount });
    }
    used = [];
  }
  return out;
}
/**
 * 2.104.0: how much of payment no is early help (rands), less what went back to money paid ahead. Most early help is marked after the payment
 * was confirmed, and is then only in the credit lines; saved: what the payment itself says (p.applied.early), when no line does.
 */
export function earlyKept(log, no, saved = 0) {
  const sum = (kind) => (log || []).filter((c) => c && c.reason === `${kind}: ${no}`).reduce((s, c) => s + Math.abs(Number(c.amount) || 0), 0), put = sum('Kept for Help to finish');
  return put > 0 ? Math.max(0, Math.round((put - sum('Early help back')) * 100) / 100) : Number(saved || 0);
}

/** The first box left empty ([[id, value], …]), so the page names it before asking the server; '' when all are filled in. */
export const firstEmpty = (boxes) => ((boxes || []).find(([, v]) => !String(v ?? '').trim()) || [''])[0];

/**
 * "Is this your own phone?" (2.55.14): asked once after signing in with the form, when "This is my own phone" was not ticked, so a
 * member on their own phone is not signed out each time the app closes. Never while a super admin views a member's page.
 */
export const askOwnPhone = ({ ticked, viewing }) => !ticked && !viewing;

/**
 * Report a death, one step per screen (2.55.14, as Pay since 2.35.0): the step a history entry stands for. 0 is the screen as it
 * opened: Your requests when the member has some, else step 1.
 */
export const repStepOf = (state) => (state && state.v === 'report' && [1, 2, 3].includes(state.rs) ? state.rs : 0);

/**
 * Home's line for what a member gave to help finish (paintBoost): 'off' (closed, part given back), 'back' (all given back), 'some'
 * ("Given back so far: R…", once something came back) or 'thanks' (2.59.4, the owner, 23 Dec 2026: nothing given back yet says
 * "Thank you."; "Given back so far: R0" right after giving read like a mistake).
 */
export const boostMineLine = ({ state, back }) => (state === 'off' || state === 'back' ? state : Number(back) > 0.004 ? 'some' : 'thanks');

/*
 * 2.75.0, cash deposit slips (the owner, 24 Dec 2026: "have an option like a cash deposit slip, EFT etc. when paying, so we know we're
 * dealing with a cash deposit slip"). Pay no longer ticks EFT by itself: the member chooses. A member who chose EFT but adds a photo
 * of a paper slip is asked once "Is this a cash deposit slip?". The slip's words are not read on the member's phone (the reader is
 * about 9 MB: too much data); a photo taken with the phone's camera is what a paper slip looks like, and an EFT proof is a
 * screenshot or the bank app's PDF. The admins' own read of the slip asks them the same question (web/admin/todoitems.js kindAsk).
 */
/** The ways to pay on Pay (the values the server keeps: member.js submitPayment). None is ticked until the member chooses. */
export const PAY_HOWS = ['EFT', 'Cash deposit', 'Cash to an admin'];

/**
 * Was this JPEG taken by a phone's camera? true when its EXIF names the camera's maker (tag 0x010F, Make). Screenshots (PNG, or a JPEG
 * with no camera tags) and pictures sent on through WhatsApp (their tags are taken off) are not. bytes: the start of the file.
 */
export function cameraPhoto(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (b[0] !== 0xff || b[1] !== 0xd8) return false;
  let i = 2;
  while (i + 4 < b.length && b[i] === 0xff) {
    const marker = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (marker === 0xe1 && String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]) === 'Exif') return tiffHasMake(b, i + 10);
    if (marker === 0xda) return false; // the picture itself starts: no more tags
    i += 2 + len;
  }
  return false;
}
function tiffHasMake(b, t) {
  if (t + 8 > b.length) return false;
  const le = b[t] === 0x49, u16 = (o) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
  const u32 = (o) => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 2 ** 24 : b[o] * 2 ** 24 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]));
  const ifd = t + u32(t + 4);
  if (ifd + 2 > b.length) return false;
  const n = u16(ifd);
  for (let k = 0; k < n && ifd + 2 + k * 12 + 2 <= b.length; k++) if (u16(ifd + 2 + k * 12) === 0x010f) return true;
  return false;
}

/**
 * Ask "Is this a cash deposit slip?" before sending? Only when the member chose EFT, the proof is a photo (never a PDF) taken with the
 * camera here or with the phone's camera (cameraPhoto), not shared from a banking app, and not asked already for this file.
 */
export const depositAsk = ({ method, isPdf, via, camera, asked }) => method === 'EFT' && !asked && !isPdf && via !== 'share' && (via === 'cam' || !!camera);

/** Home tells about a stopped contribution for this many days: a new phone does not bring back an old one. */
export const STOP_NEWS_DAYS = 60;
/**
 * 2.76.0: a contribution this member paid for was stopped, and what they paid is money paid ahead now (the server's callstop.js). Told
 * once: the newest one not closed on this phone yet, or null. seen: what was closed ('L-0009 L-0012').
 */
export function stopNews(me, seen, msOf, now = Date.now()) {
  const done = String(seen || '').split(' ');
  return ((me && me.callStops) || []).filter((x) => x && /^L-\d+$/.test(x.callId) && Number(x.amount) > 0 && !done.includes(x.callId) && now - msOf(x.at) < STOP_NEWS_DAYS * 864e5).pop() || null;
}

/** 2.122.2: good news on Home (a payment confirmed, help given) is never first told more than a week after it happened. */
export const NEWS_LATEST = 7 * 864e5;
/**
 * 2.122.2 (the owner, 31 Dec 2026: the thank-you after a payment or help "stays for far too long", members took it for something new, and
 * "when seen should disappear"). Told once: raw is what this phone keeps, { key: when it was seen }; key: the news, with what it says
 * (more given back is new news); at: when it happened (ms; 0: not known); here: the keys on the page the member is looking at now (a Set),
 * so drawing that page again keeps them. Returns { show, raw }: raw is what to keep once it is seen, with anything older than 200 days
 * dropped (help can run for 120).
 */
export function newsShown(raw, key, at, here, now = Date.now()) {
  if (here && here.has(key)) return { show: true, raw };
  let kept = {};
  try { const k = JSON.parse(raw || '{}'); if (k && typeof k === 'object' && !Array.isArray(k)) kept = k; } catch { /* damaged: start again */ }
  if (Number(kept[key]) > 0 || (at && now - at >= NEWS_LATEST)) return { show: false, raw };
  const left = Object.fromEntries(Object.entries(kept).filter(([, v]) => now - Number(v) < 200 * 864e5));
  return { show: true, raw: JSON.stringify({ ...left, [key]: now }) };
}
