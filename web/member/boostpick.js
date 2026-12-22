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
