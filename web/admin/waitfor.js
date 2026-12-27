// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.78.0: "Waiting for a different person". Half of all payments are recorded by an admin, and those wait hours for a different admin
// to confirm them: the check takes seconds, the wait is for the second person. After recording, one button writes a WhatsApp text the
// admin sends by hand to the other admins: how many payments wait and their total, and a link to To do. Counts and the total only:
// never a name, a BP number or a payment number (it may be sent to any chat). It changes nothing: a different admin still confirms
// each payment, with every check of adminDecidePayment. Pure rules, no page access: the unit tests check them.
import { cardBlock } from './claim.js';

/**
 * The payments waiting for a check that this admin may not confirm themselves (claim.js cardBlock, the two-admin rule the server
 * uses): recorded by them, or for them by Claude, its proof added for them by Claude, re-opened by them, or its amount set by them.
 * 2.89.0: alone: a super admin who confirms alone now (state.js aloneNow): their own payments do not wait for anybody else.
 * { n, cents }: how many, and their total in cents (so R75.50 + R74.50 is R150 exactly).
 */
export function waitingMine(payments, email, alone = false) {
  const mine = (payments || []).filter((p) => p && p.status === 'to-check' && !!cardBlock(email, p, alone));
  return { n: mine.length, cents: mine.reduce((t, p) => t + Math.round(Number(p.amount || 0) * 100), 0) };
}

/** The WhatsApp text: "6 payments (R450) wait for a different admin to check. Please open To do: <link>". money(cents) writes the amount.
 * who (2.103.0): 'super' for a super admin, while only they confirm payments (confirmby.js). */
export function waitText({ n, cents }, link, money, who = 'different') {
  const one = n === 1;
  return `${n} ${one ? 'payment' : 'payments'} (${money(cents)}) ${one ? 'waits' : 'wait'} for a ${who} admin to check. Please open To do${link ? `: ${link}` : '.'}`;
}

/** The link to To do: this site's own address (To do is the first screen), with the society when the admin has more than one. */
export function todoLink({ origin, path, sid, many }) {
  return `${origin}${path || '/'}${many && sid ? `?s=${encodeURIComponent(sid)}` : ''}`;
}
