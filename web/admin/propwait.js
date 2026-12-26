// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.85.2: Claude's proposals in To do. The owner accepted Q-0001 and could not find where the second admin confirms it: the proposals
// lived only under More > Fix the money, and nothing told the other full admins that one waited for them. To do now shows one line,
// "Claude's proposals: N wait for you", counting only what this admin may do (the server's mayAccept and mayConfirm, adminproposals.js
// mayOf, the same rules the page and the save use). And on the page, an admin who can never confirm one (they accepted it, recorded
// what it corrects, Claude works for them, it is about their own membership) is told so at the top of the card, with no Open buttons:
// on Q-0001 an admin opened the slip and the line and only then saw a grey reason. Pure rules, no page access: the unit tests check them.

/**
 * What waits for this admin: { accept, confirm, n }. accept: proposed ones this admin may accept; confirm: accepted ones this admin may
 * confirm (mayConfirm is 'yes' when only the open steps are left: the server reads it as if they opened both). Anything else is left out.
 */
export function proposalsWaiting(list) {
  const rows = Array.isArray(list) ? list.filter(Boolean) : [];
  const accept = rows.filter((p) => p.statusNow === 'proposed' && p.mayAccept === 'yes').length;
  const confirm = rows.filter((p) => p.statusNow === 'accepted' && p.mayConfirm === 'yes').length;
  return { accept, confirm, n: accept + confirm };
}

/**
 * To do's line, or null: full admins only, and only when something waits for them. { label: "Claude's proposals: 3 wait for you",
 * sub: "2 to accept · 1 to confirm", n: 3 } (the row shows "Claude's proposals", the sub and n in its badge; label is read out).
 */
export function proposalsLine(w, isFull) {
  if (!isFull || !w || !(w.n > 0)) return null;
  const parts = [w.accept ? `${w.accept} to accept` : '', w.confirm ? `${w.confirm} to confirm` : ''].filter(Boolean);
  return { label: `Claude's proposals: ${w.n} ${w.n === 1 ? 'waits' : 'wait'} for you`, sub: parts.join(' · '), n: w.n };
}

/** May this admin open the slip and the bank line on an accepted card? Only when they could confirm it once both are open. */
export const mayOpen = (p) => !!p && p.statusNow === 'accepted' && p.mayConfirm === 'yes';

/** The server's reason inside "because …": its first word in small letters when it is an ordinary word (never Q-0001 or Claude). */
const inSentence = (why) => String(why || '').trim().replace(/^(You|Only|Open|Proposal)\b/, (w) => w.toLowerCase());

/**
 * The line for an accepted card this admin cannot confirm, in place of the grey reason: who confirms it and how, then why not them
 * (the server's own reason). needSlip: the card has a slip to open as well as the bank line.
 */
export function cantConfirmText(why, needSlip, needFrom = false, needLine = true, needStatement = false) {
  // 2.86.0: a move (moveToLine) has two bank lines, the old one and its own. 2.88.0: a turned-down payment may have no bank line, and
  // "no money in the bank" opens the bank statement of those days.
  const lines = needFrom ? 'both bank lines' : needLine ? 'the bank line' : '';
  const opens = [needSlip ? 'the slip' : '', lines, needStatement ? 'the bank statement' : ''].filter(Boolean).join(' and ');
  const reason = inSentence(why);
  return `Waiting for a second admin: another full admin opens ${opens} on their own phone and taps Confirm.${reason ? ` You can't confirm this one because ${reason}` : ''}`;
}

/*
 * 2.85.2 (the owner's decision of 25 Dec 2026, a third admin off sick): a SUPER admin may be the second admin (B) even though Claude works
 * for them, and is held responsible. Only that one rule is lifted (the server's proposals.js overrideBlock and mayOverride, claim.js for
 * Claude's top-ups): B is still never A, never who recorded or added what it corrects, never about their own membership, and still opens
 * the slip and the bank line first. The same words and the same 10 letters as the server (a unit test keeps them the same).
 */
export const OVERRIDE_MIN = 10;
export const OVERRIDE_TICK = 'I confirm this myself and am responsible for it';
/** 2.88.7: 9 or more digits in a row, also with spaces, dots, commas or dashes between them (the server's proposals.js longNumber). */
export const longNumber = (s) => /\d{9,}/.test(String(s == null ? '' : s).replace(/(\d)[\s.,-]+(?=\d)/g, '$1'));
export const OVERRIDE_LONG = 'The reason may not hold a cellphone, ID or account number (9 or more digits).';
/**
 * What is missing before the page sends it, or '': the reason (at least 10 letters), the tick, and (2.88.7) no cellphone, ID or account
 * number in the reason (it goes in the log). The server checks again (overrideBlock).
 */
export function overrideProblem(why, own) {
  if ((String(why || '').match(/[A-Za-z]/g) || []).length < OVERRIDE_MIN) return `Say why you confirm it yourself, in at least ${OVERRIDE_MIN} letters (it is kept in the log).`;
  if (own !== true) return `Tick "${OVERRIDE_TICK}".`;
  if (longNumber(why)) return OVERRIDE_LONG;
  return '';
}
/**
 * 2.88.9: a super admin taking back another admin's accept says why (at least 10 letters, never a cellphone, ID or account number: it goes
 * in the log), the same as the server's proposals.js unacceptBlock. '' when it may be sent.
 */
export function unacceptProblem(why) {
  if ((String(why || '').match(/[A-Za-z]/g) || []).length < OVERRIDE_MIN) return `Say why you take back another admin's accept, in at least ${OVERRIDE_MIN} letters (it is kept in the log).`;
  if (longNumber(why)) return OVERRIDE_LONG;
  return '';
}
