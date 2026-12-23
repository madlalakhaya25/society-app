// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.2: which family Pay offers for Help to finish, when more than one is open. A plain function with no page access, so the unit
// tests check it (tests/unit/boostpick.test.mjs).

/**
 * asks: what the server asks of this member now ([{ no, person, amount }]); pick: the request they tapped "Add it to a payment" for
 * on Home, or ''. Returns { ask, ticked }: the family they chose, ticked, while it is still asked; otherwise the first family (or
 * null), never ticked, so money never goes to a family the member did not choose.
 */
export function boostChoice(asks, pick) {
  const list = asks || [], chosen = pick ? list.find((a) => a.no === pick) : null;
  return { ask: chosen || list[0] || null, ticked: !!chosen };
}

/**
 * 2.55.12 (the owner, 23 Dec 2026): Pay opened from Home's "Add it to a payment" by a member who owes nothing is only about the
 * help, so it hides the pay-ahead prompts ("You are up to date. Pay ahead…" and the "1 ahead R75" quick amounts). owed: how many
 * things the member owes; fromHelp: Pay was opened from the help (boostChoice's ticked); ticked: the help box is ticked now.
 * Unticking the help, Pay opened by itself, or anything owed: shown as before.
 */
export const helpOnly = ({ owed, fromHelp, ticked }) => !owed && !!fromHelp && !!ticked;
