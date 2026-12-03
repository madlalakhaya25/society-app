# Possible doubles: flag a payment that may be entered twice (design, 3 Dec 2026)

## Why
Admins and members do not always work together. A member may upload a slip and also send it to an admin, or two admins may each
record the same slip, and the same money ends up recorded twice. On 3 Dec the live data had 13 pairs of confirmed payments for the same
member and amount within 24 hours (two admins 6 minutes apart; several member upload + admin entry). Doubles give members credit they
did not pay for.

## Goals
- Flag a possible double so an admin compares before saving or confirming.
- Cover every way in: admin recording (Record a payment, Record proofs), and member uploads.
- Check the doubles already confirmed, once.

## Non-goals and anti-goals
- Never refuse money a member paid (the 3 Dec rule): a flag, never a block. The existing exact-same-file check stays as it is.
- No flag on members' screens: members are not asked about doubles.
- Not a bank-statement match (that is the Money check).

## The rule (approved)
Another payment that is not rejected, for the **same member** and the **same amount**, received **within 2 days** (either side) or with
the **same paid-on date**.

## Approaches
1. Flag on the server when the payment is filed, stored on the payment (chosen): one rule in `rules.js`, used by admin and member
   filing; the confirm card reads the stored flag, and the record form asks before saving.
2. Work it out in the browser when the card is shown: no stored record and misses payments the page has not loaded.
3. Block like the current twin check, with an override: works against "never refuse money already paid" and the user asked for a flag.

## Design
- `rules.possibleDoubles(p, others, days = 2)`: the other payments that match the rule (not rejected, same bp, same amount, received
  within 2 days or same paidOn).
- Admin filing (`filePayment`): the current twin check is replaced by this rule. Without `allowDup` it fails with
  "Possible double: BP-0103 already has P-0527 for R75 (from the member, 4 h ago). Same slip?" and the form offers Save anyway /
  Don't save (the existing allowDup path). When saved anyway, or the exact-file check is passed with allowDup, the match is stored.
- Every new payment (admin or member) stores `doubles: ['P-0527', …]` and a note in `checks` ("Possible double of P-0527 (R75, from the
  member)"). Member filing never fails for it.
- Confirm card (To do, Payments): an orange "Possible double of P-0527" line with a button to open that payment's proof beside it. The
  card must stay under 700px.
- One-off: list the confirmed pairs (the 13) for the owner to check against the bank statement. Not in the app: a list in the
  scratchpad, since it names members.

## Left to the builder
Exact wording, how the other proof opens (the existing proof viewer), and tests (unit for the rule; screens check for the card).
