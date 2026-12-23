// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.14 (the hands-on review of the member page, 23 Dec 2026): small rules the member page follows, as plain functions with no
// page access, so the unit tests check them (tests/unit/memberux.test.mjs). app.js puts the words in the member's language.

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
