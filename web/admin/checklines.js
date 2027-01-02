// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.92.6, checks made simple (the owner, 26 Dec 2026: the check drop-downs are "too information centric... the way it's displayed is
// tedious"). The nightly money checks (supabase/functions/api/lib/nightcheck.js CHECKS) shown as a few lines on Checks on all
// records, the one page for them (the Nightly check page is folded into it). Pure words and shapes, tested with made-up data
// (tests/unit/checklines.test.mjs); fixmoney.js draws them, nightcheck.js uses them for To do's and Money's one line.
//   A line that failed, closed: what is wrong in 8 words or fewer, the count, the amount, one button.
//   Opened: one line per thing found, each with its own button that lands on it, and its facts behind a small "Facts" tap; under them at
//   most one grey line of 15 words or fewer.
//   Lines that passed: one closed line, "11 of 14 fine". The five quiet checks show only when they fail.
// 2.107.0: a line for closed months (17 checks, 9 lines): the two sides of a closed month are not what they were when it was closed.
// 2.103.0: two more lines, a change made outside the app and a night with no backup (16 checks, 8 lines); the statement line says both sides
// ("Bank +R…, app +R…": what each has more; short, so it fits two lines at 320 px), never only what is left when one is taken off the other.
// Only record numbers, dates and amounts are shown, never names (as casetext.js).
import { R, fmtDate, fmtWhen } from './format.js';
import { caseView, nice } from './casetext.js';

/** The lines and the checks in each, in the order they show. Two lines group checks that say one thing. */
export const LINES = Object.freeze([
  ['ledger', ['ledger']],
  ['credit', ['credit']],
  ['paidMarks', ['calls', 'fee', 'collected']], // "paid marks have money"
  ['family', ['paidOut', 'parts']], // "family payments add up"
  ['statement', ['statement']],
  ['closed', ['closed']], // 2.107.0
  ['bank', ['bank']],
  ['outside', ['outside']],
  ['backup', ['backup']],
]);
/** The quiet checks: they keep running every night and show only when they fail (finance review, 26 Dec 2026: 0 failures in 24 runs). */
export const QUIET = Object.freeze(['twoOpen', 'stopped', 'boost', 'early', 'robotLines']);
/** The line each check shows under (a quiet check is a line of its own when it fails). */
export const LINE_OF = Object.freeze(Object.fromEntries([...LINES.flatMap(([line, ids]) => ids.map((id) => [id, line])), ...QUIET.map((id) => [id, id])]));
/** A row key on the page for a check or a line ("c-calls" opens "c-paidMarks"), so old links land on the line. */
export const lineKey = (id) => `c-${LINE_OF[id] || id}`;

/** What is wrong, first, in 8 words or fewer (a unit test counts them). */
export const VERDICT = Object.freeze({
  ledger: 'Ledger and records differ',
  credit: 'Credit differs from its history',
  paidMarks: 'Paid marks with no money behind them',
  family: 'Family payments do not add up',
  statement: 'Bank and ledger apart',
  closed: 'A closed month has changed',
  bank: 'Confirmed, but no bank line',
  outside: 'Changed outside the app',
  backup: 'No backup last night',
  twoOpen: 'Two contributions open for one request',
  stopped: 'Stopped contribution not finished',
  boost: 'Help to finish does not add up',
  early: 'Early help does not add up',
  robotLines: 'Bank lines Claude set aside',
});
/** A line that passed, in the "fine" fold. */
export const FINE = Object.freeze({
  ledger: 'The ledger matches the records', credit: 'Credit adds up', paidMarks: 'Paid marks have money', family: 'Family payments add up',
  statement: 'Bank and ledger agree', closed: 'Closed months have not changed', bank: 'Confirmed payments are in the bank',
  outside: 'No record changed outside the app', backup: 'The backup ran last night',
});
/** The quiet checks in a few words, for the "fine" fold. */
export const QUIET_WORDS = Object.freeze({ twoOpen: 'one contribution per request', stopped: 'stopped contributions', boost: 'Help to finish', early: 'Early help', robotLines: 'bank lines Claude set aside' });
/**
 * The one grey line under a line's things, only where it changes what an admin does: 11 words or fewer, so with "N more not shown." it
 * stays within 15. parts: said when only the part payments check failed (the recount is in Other tools on this page).
 */
export const NOTE = Object.freeze({
  ledger: 'Entries are never changed: a developer adds a correcting entry.',
  credit: 'A credit change with a reason puts it right.',
  paidMarks: 'Payment undone or never confirmed? The contribution is owed again.',
  family: 'The family keeps what they received. Ask a developer first.',
  parts: 'A super admin counts them again in Other tools, below.',
  statement: 'Each side must be R50 or less.',
  closed: 'Look what changed. To put it right, re-open that month.',
  bank: 'Not in the bank? Undoing it needs a second admin.',
  outside: 'Ask who made this change and why.',
  backup: 'Tell the owner today.',
  twoOpen: 'Close the extra contribution, or ask a developer.',
  stopped: 'The app tries again by itself. Do not pay the family.',
  boost: 'Only the app changes it: ask a developer, never by hand.',
  early: 'Only the app changes it: ask a developer, never by hand.',
  robotLines: 'Look at each on the statement; save it yourself if right.',
});
/**
 * What an admin does about each check, in full (was nightcheck.js WHAT_TO_DO, on the Nightly check page): behind "What to do, in full"
 * at the end of an opened line, so nothing it said is lost. 2.92.6: the places are today's (Approvals, Other tools on this page).
 */
export const WHAT_TO_DO = Object.freeze({
  ledger: 'Open Money, Ledger: its check lists the same numbers. Entries are never changed; a developer puts a mistake right with a new entry.',
  credit: 'Open the member (Find) and look at the credit history: a credit change (with a reason) puts it right.',
  calls: 'Open the member and the payment. If the payment was undone or never confirmed, the contribution is owed again. Ask a developer if it is not clear.',
  fee: 'Open the member: a joining fee marked paid should have a confirmed payment.',
  collected: 'Compare who paid the contribution (Money) with its confirmed payments. Ask a developer if the numbers do not add up.',
  // 2.55.13: a family paid more than its contribution collected now (usually a payment undone after the family was paid).
  paidOut: 'Open the support request and the contribution (Money): which payment was undone after the family was paid? The family keeps what they received. Tell the owner: the gap is covered by the fund or by members who still owe that contribution. Ask a developer before changing anything.',
  parts: 'A super admin: Other tools (super admin), at the end of this page, Part payments: type the member number and tap Check part payments. It counts them again from the confirmed payments and saves only after you look. A payment undone by hand: ask a developer.',
  statement: 'The bank has money the app does not have, or the app has money the bank does not have. Each side must be R50 or less: R1,000 each way is not R0. Open the statement in Money, Bank and app: it shows what makes up the gap, line by line, by what you must do. If its lines are not saved, upload the statement there.',
  closed: 'This month was closed, and its two sides are not what they were then: the first amount is what the bank has more, the second what the app has more. Usually a payment was confirmed later with a paid date in that month. Open the month in Money, Bank and app. To put something right in it, a super admin re-opens it first and a different full admin approves.',
  bank: 'On the statement they are under Confirm, Match or Put right, or tied by the app. If one is not there, ask the member for the slip. Undo it only with a second admin. "Claude saw it on the statement": find it on the bank statement, then use its row in Approvals. On a confirmed payment one full admin taps Accept and a different full admin taps Confirm; on a payment still waiting for a check, tap Yes. Not seen takes the mark off.',
  outside: 'These records were changed straight in the database, not in the app, so no second admin saw it and the activity log may not say it. Ask who made this change and why. If nobody knows, tell the owner today. A change stays on this list for 7 days.',
  backup: 'Tell the owner: open the backup script in Google Apps Script, look at its last runs, and run it once by hand. A super admin sees the last backup in More, App health.',
  twoOpen: 'Close the extra contribution, or ask a developer.',
  stopped: 'The app tries again by itself. If it is still here tomorrow, open the members named, and ask a developer. Do not pay the family.',
  robotLines: 'Claude saved these bank lines as dealt with, with a reason from the list. Look at each on the bank statement and save it yourself if it is right.',
  boost: 'Open the support request (Help to finish) and the member\'s credit history. Gifts and money given back are only made by the app: ask a developer, and do not change credit by hand for it.',
  early: 'Open the member: Kept for Help to finish and the credit history. Early help is only kept, used and given back by the app: ask a developer, and do not change credit by hand for it.',
});
/** At most this many things a line lists (the server keeps 50 a check). */
export const MAX_SHOWN = 20;
/** Checks about one member's records: a thing found with a BP number opens that member. */
const MEMBER = ['credit', 'calls', 'fee', 'parts', 'boost', 'early', 'stopped'];
const words = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length;
export const wordCount = words;

/** The amount of a "bank" thing found ("P-0440 R150 paid 2026-11-22: …"), in rand, or 0. */
const payAmount = (text) => { const m = /^P-\d{4,6} R([\d,]+(?:\.\d+)?)/.exec(String(text || '')); return m ? Number(m[1].replace(/,/g, '')) : 0; };

/**
 * Where one thing found lands (pure): { label, bp } (the member), { label, go, tab? } (a page, at its part), { label, to } (a row on this
 * page), or null (its facts only). id: the check that found it; c: the thing (moneycases.js { text, bps, facts }).
 */
export function itemGo(id, c) {
  const text = String((c && c.text) || ''), bps = caseView(c).bps;
  if (id === 'statement') return /money-out bank line/.test(text) ? { label: 'Write them down', to: 't-moneyOut' } : { label: 'Open Bank and app', go: 'bankgap' };
  if (id === 'closed') return { label: 'Open Bank and app', go: 'bankgap' };
  if (id === 'bank') return /probably on bank line/i.test(text) || !bps.length ? { label: 'Open the statement', go: 'bankgap', tab: 'find' } : { label: `Open ${bps[0]}`, bp: bps[0] };
  if (id === 'ledger') return { label: 'Open the ledger', go: 'ledger' };
  if (id === 'backup') return null;
  if (id === 'robotLines') return { label: 'Open Totals and Excel', go: 'reconcile' };
  if (bps.length === 1 && (MEMBER.includes(id) || id === 'collected')) return { label: `Open ${bps[0]}`, bp: bps[0] };
  if (id === 'paidOut') return { label: 'Open Families to pay', go: 'topay' };
  if (['collected', 'twoOpen', 'stopped', 'boost'].includes(id)) return { label: 'Open Money', go: 'calls' };
  return bps.length ? { label: `Open ${bps[0]}`, bp: bps[0] } : null;
}

/**
 * One thing found, as one line (pure): { id (the check), head (BP and what it is), sub (the first sentence of what is odd), facts
 * ([[label, value]], with what was found in full when the line is cut), go }.
 */
export function itemOf(id, c) {
  const raw = String((c && c.text) || ''), v = caseView(c), bps = v.bps;
  const month = id === 'closed' && /^The month (.+?) was closed at (.+?); now it is (.+?)\.$/.exec(raw); // 2.107.0: the month, then both pairs of amounts, never cut
  if (month) return { id, head: month[1], sub: `Closed at ${month[2]}, now ${month[3]}.`, facts: v.facts || [], go: itemGo(id, c) };
  // "BP-0102 L-0007: marked paid, but…": the BP number is said once, in front; what it is about, then what is odd.
  const at = raw.search(/: /), before = at > 0 && at < 60 ? raw.slice(0, at) : '', about = bps.reduce((t, b) => t.replace(b, ''), before).trim();
  const top = nice(about || (before ? raw.slice(at + 2) : raw)), rest = about ? nice(raw.slice(at + 2)) : '';
  const who = bps.length > 2 ? `${bps.length} members` : bps.join(', ');
  const head = cut(top.replace(/^./, (x) => (about ? x : x.toUpperCase())), 60);
  // A direction to another page ("Checks on all records, Money out…") is never a line: the button lands there.
  const first = (/^.*?[.!?](?=\s|$)/.exec(rest) || [rest])[0], sub = DIRECTION.test(first) ? '' : cut(first, 90).replace(/^./, (x) => x.toUpperCase());
  const whole = head !== top || first !== rest || sub.endsWith('…');
  return { id, head: [who, head].filter(Boolean).join(' · '), sub, facts: [...(v.facts || []), ...(whole ? [['Found', nice(raw)]] : [])], go: itemGo(id, c) };
}
/** The start of a direction in words to a page (the server's old case texts, put right by casetext.js newNames). */
const DIRECTION = /^(?:Checks on all records|Bank and (?:app|fixes)|Approvals|Open (?:Money|the))\b/;
/** Cut at a word, with "…", when longer than n letters. */
const cut = (t, n) => (t.length <= n ? t : `${t.slice(0, n).replace(/\s+\S*$/, '')}…`);

/** The things a check found, with the members they are about ({ text } for a check saved before 2.49.0). */
const found = (c) => c.cases || (c.items || []).map((text) => ({ text }));

/**
 * One line from its checks (pure): { id, ids, status ('fail' | 'unchecked' | 'ok'), count, amount (rand, 0: none), items (shown, at most
 * MAX_SHOWN), more (not shown), verdict, note, go (the closed row's one button), checks }.
 */
export function lineOf(id, checks) {
  const bad = checks.filter((c) => c.status === 'fail'), status = bad.length ? 'fail' : checks.some((c) => c.status === 'unchecked') ? 'unchecked' : 'ok';
  const all = bad.flatMap((c) => found(c).map((x) => itemOf(c.id, x)));
  const count = bad.reduce((t, c) => t + Number(c.count || 0), 0), items = all.slice(0, MAX_SHOWN), more = Math.max(0, count - items.length);
  const st = bad.find((c) => c.id === 'statement');
  const amount = id === 'bank' ? bad.flatMap((c) => found(c)).reduce((t, x) => t + payAmount(x.text), 0) : 0;
  const note = id === 'family' && !bad.some((c) => c.id === 'paidOut') && bad.some((c) => c.id === 'parts') ? NOTE.parts : NOTE[id] || '';
  // Example B of the review: the amounts in the verdict. 2.103.0: both sides; a check saved before 2.103.0 has only what was left when one
  // side was taken off the other, so its amount is not shown any more.
  const verdict = sidesOf(st) || VERDICT[id] || (checks[0] && checks[0].title) || id;
  return { id, ids: checks.map((c) => c.id), status, count, amount, items, more, verdict, note: status === 'fail' ? greyLine(note, more) : '', go: lineGo(id, items, count), checks };
}
/** The grey line: "N more not shown." first when the list is cut (15 words at most). */
export const greyLine = (note, more) => [more ? `${more} more not shown.` : '', note].filter(Boolean).join(' ');

/**
 * The closed row's one button (pure): one thing found: its own button; else the page that has them all, or "See the N" (opens the row).
 */
export function lineGo(id, items, count) {
  if (items.length === 1 && count <= 1 && items[0].go) return items[0].go;
  if (id === 'bank') return { label: 'Find them', go: 'bankgap', tab: 'find' };
  if (['statement', 'closed'].includes(id)) return { label: 'Open Bank and app', go: 'bankgap' };
  if (id === 'robotLines') return { label: 'Open Totals and Excel', go: 'reconcile' };
  if (id === 'ledger') return { label: 'Open the ledger', go: 'ledger' };
  return { label: `See the ${count}`, open: true };
}

/**
 * The 14 checks as lines (pure). check: the last nightly check (adminMoneyCheck's check) or null. Returns { lines (every line that has a
 * check, quiet ones only when they did not pass), bad (failed), unchecked (could not run: their titles), fine (lines that passed), passed,
 * total (checks), quietFine (quiet checks that passed) }.
 */
export function checkLines(check) {
  const all = ((check && check.checks) || []).filter((c) => c && c.id), by = new Map(all.map((c) => [c.id, c]));
  const lines = [];
  for (const [id, ids] of LINES) { const cs = ids.map((i) => by.get(i)).filter(Boolean); if (cs.length) lines.push(lineOf(id, cs)); }
  for (const id of QUIET) { const c = by.get(id); if (c && c.status !== 'ok') lines.push(lineOf(id, [c])); }
  // A check added to the server later than this page: a line of its own, never hidden.
  for (const c of all) if (!LINE_OF[c.id] && c.status !== 'ok') lines.push(lineOf(c.id, [c]));
  return { lines, bad: lines.filter((l) => l.status === 'fail'), unchecked: all.filter((c) => c.status === 'unchecked').map((c) => c.title),
    fine: lines.filter((l) => l.status === 'ok'), passed: all.filter((c) => c.status === 'ok').length, total: all.length,
    quietFine: QUIET.filter((id) => by.get(id) && by.get(id).status === 'ok') };
}

/** "11 of 14 fine" (pure). */
export const fineWords = (k) => `${k.passed} of ${k.total} fine`;
/** The lines that passed, in a few words each (pure): "Paid marks have money (3 checks)", then the quiet ones in one line. */
export function fineList(k) {
  // 2.127.0: bank and app further apart than R50, all of it explained: fine, and said here so nobody wonders where it went.
  const far = (l) => { const c = l.id === 'statement' && l.checks[0]; return c && c.sides && Math.abs(Number(c.gap) || 0) > 5000 ? `: each side is R50 or less, ${rands(c.sides.explained)} is explained` : ''; };
  const out = k.fine.map((l) => `${FINE[l.id] || l.verdict}${l.ids.length > 1 ? ` (${l.ids.length} checks)` : ''}${far(l)}`);
  if (k.quietFine.length) out.push(`${k.quietFine.length} quiet ${k.quietFine.length === 1 ? 'check' : 'checks'}: ${k.quietFine.map((id) => QUIET_WORDS[id]).join(', ')}`);
  return out;
}

/** "Confirmed, but no bank line · R215.00", for To do's and Money's one line (pure). */
export const lineText = (l) => [l.verdict, l.amount ? R(l.amount) : ''].filter(Boolean).join(' · ');

/* ---------- To do's line and Money's Checks row (were in nightcheck.js) ---------- */

/**
 * 2.56.0 (the owner, 23 Dec 2026: "the red money check banner is a bit in your face"): the checks that are serious enough for a small
 * red badge: a family paid more than was collected, the ledger or a member's credit not adding up. Everything else is a calm row. 2.103.0: and a
 * record changed outside the app, and a night with no backup.
 */
export const SERIOUS = Object.freeze(['paidOut', 'ledger', 'credit', 'outside', 'backup']);
/** Cents as "R1,344.30". */
const rands = (c) => { const a = Math.abs(Math.round(Number(c) || 0)); return `R${String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${String(a % 100).padStart(2, '0')}`; };
/**
 * 2.103.0: the statement check's two sides in 8 words or fewer (pure), '' when it did not save them. 2.127.0: red is only a side over R50 (as
 * the server, and as closing a month), or lines that were not saved. "All explained": put right since the night, until the next check runs.
 */
function sidesOf(st) {
  const s = st && st.sides;
  if (!s) return '';
  if (st.unsaved && s.bankMore <= 5000 && s.appMore <= 5000) return 'Bank lines not all saved';
  if (st.live && s.bankMore <= 5000 && s.appMore <= 5000 && Math.abs(st.gap) <= 5000) return 'Bank and app balanced now'; // 2.106.0: fixed since the night
  return s.bankMore > 5000 || s.appMore > 5000 ? `Bank +${rands(s.bankMore)}, app +${rands(s.appMore)}` : `Bank and app ${rands(st.gap)} apart, all explained`;
}
/** The two sides as they are now (adminBankSides), in the same words, for the Money tab's row. */
export const liveWords = (now) => sidesOf({ sides: now, gap: now.apart, live: true });
/**
 * 2.106.0 (WO-12b): the last check with the statement's two sides as they are now (pure), so this line, the Money tab's row and the page say
 * the same numbers. live: the server's adminBankSides (cents), or null. Only a statement line that failed says numbers, so only that one
 * changes; it stays on the list until the check runs again (Run it now). Never the check itself: a copy.
 */
export function withLiveSides(check, live) {
  if (!check || !live) return check;
  return { ...check, checks: (check.checks || []).map((c) => (c.id === 'statement' && c.status === 'fail' ? { ...c, sides: { bankMore: live.bankMore, appMore: live.appMore }, gap: live.apart, live: true } : c)) };
}
/** After this the nightly check has missed a night (as the backup: lib/slipstore.js BACKUP_LATE_HOURS). */
const CHECK_LATE_HOURS = 36;
/** 2.127.0: "Last nightly check: 41 hours ago" when the last check is over 36 hours old, else '' (pure). Never run yet: '' (a new society). */
export function lateCheck(c, now = Date.now()) {
  const d = c && c.at ? new Date(c.at).getTime() : 0, hours = Math.floor((now - d) / 36e5);
  return !(d > 0) || now - d <= CHECK_LATE_HOURS * 36e5 ? '' : `Last nightly check: ${hours < 48 ? `${hours} hours ago` : `${Math.floor(hours / 24)} days ago`}`;
}
/**
 * The line on the first screen (pure): { text, red, serious, go, tab, count, sides?, gapTo?, at? } from the last check (adminMoneyCheck; null
 * when it has never run). red: something to look at (a line failed or a check could not run); serious: one of SERIOUS found something.
 * 2.92.6: it always opens Checks on all records ('fixmoney'), at the failing line when only one failed (tab: its row key); count is the
 * number of lines that failed (as Checks shows them), and of checks that could not run.
 */
export function moneyLine(c) {
  if (!c) return { text: 'Not run yet. It runs every night.', red: false, serious: false, go: 'fixmoney', tab: '', count: 0 };
  // 2.56.1: "Mon, 21 Dec", never 2026-12-21. 2.103.0: with the time, so two admins with different numbers see which is newer.
  const at = fmtWhen(c.at) || fmtDate(c.day) || c.day || '', when = at ? ` (${at})` : '';
  const k = checkLines(c), bad = (c.checks || []).filter((x) => x.status === 'fail'), count = k.bad.length + k.unchecked.length;
  // 2.90.0: the last statement's difference, for the Money tab (2.103.0: both sides). The quick wins: and which statement it is about (its
  // last day), and when it was checked.
  const st = bad.find((x) => x.id === 'statement'), to = st && (/^\d{4}-\d\d-\d\d to (\d{4}-\d\d-\d\d)/.exec(String((st.items || [])[0] || '')) || [])[1];
  const gap = sidesOf(st) ? { sides: sidesOf(st), at, ...(to ? { gapTo: fmtDate(to) || to } : {}) } : {};
  if (count) {
    const serious = bad.some((x) => SERIOUS.includes(x.id)), one = k.bad.length === 1 && !k.unchecked.length ? k.bad[0] : null;
    return { text: `${one ? lineText(one) : `${count} ${count === 1 ? 'thing' : 'things'} to look at`}${one && st && st.live ? '' : when}`, red: true, serious, go: 'fixmoney', tab: one ? lineKey(one.id) : '', count, ...gap };
  }
  return { text: `${k.passed} of ${k.total} fine${when}`, red: false, serious: false, go: 'fixmoney', tab: '', count: 0 };
}
