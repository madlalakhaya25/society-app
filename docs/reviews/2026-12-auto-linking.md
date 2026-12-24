# Linking bank lines to payments automatically (review, 24 Dec 2026)

Read-only review. Live data on 24 Dec 2026 (statement 3 Nov to 24 Dec, saved 24 Dec 06:15 UTC), code on `origin/main` 2.67.0.
Aggregates only: no names, phone numbers, account numbers or bank-line words. Rules were simulated with read-only SQL. Nothing was
written to the database and no scratch files were kept.

## The numbers

**Money in: 933 bank lines, R91,632.30.**

| | Lines | Share | Amount |
|---|---|---|---|
| Tied to a payment | 857 | 91.9% | R84,143 |
| Not tied | 76 | 8.1% | R7,489.30 |

How the 857 were tied:

| How | Lines |
|---|---|
| Old money check "Save this check" (one admin, one tap, loose rule) | 702 (75%) |
| Claude or robot notes (owner or admin asked) | 115 (12%) |
| Two admins (`tieLines`, F-0025, 24 Dec) | 37 (4%) |
| Deposits recorded from the statement | 3 |
| Note only, no payment | 3 |
| **The app's own "certain" rule** | **0** |

The app's certain rule tied nothing. By the time the full statement was first saved (24 Dec), the old money check had already
tied almost everything.

**What the references say (all 933 lines).** This is the main reason lines don't link themselves:

| Reference | Lines | Share |
|---|---|---|
| A BP number | 564 | 60% |
| A name only | 280 | 30% |
| Cash deposit with no BP | 63 | 7% |
| The society's name | 18 | 2% |
| Other | 8 | 1% |

- The share with a BP number did not rise over the 7 weeks (53%, 68%, 57%, 62%, 73% by period). The Pay screen already shows the BP
  number with a Copy button.
- 66 members never put their BP number in the reference: 183 lines, 20% of all lines. 83 members do it sometimes (129 lines). 106
  always do.
- A BP number in the reference is reliable: of 536 tied lines with one, 5 (0.9%) went to another member (paying for someone else, or
  an old wrong tie). Only 1 named a BP number that isn't a member.
- Dates are rarely the problem. Line date minus paid date: same day 84%, one day 7%, 2–3 days 4%, 4–7 days 4%, 8 or more 1%.

**Why the 76 untied lines (R7,489) are untied:**

| Reason | Lines | Amount |
|---|---|---|
| Cash deposit with no reference (the app has 38 cash payments with no line, but counts and amounts do not add up week by week; for 16–22 Nov: 16 lines R1,180 against 25 cash payments R1,625) | 33 | R3,320 |
| BP number, but that member's same-amount payment is already tied to another line. Either they paid twice, or the old one-tap save tied the payment to an older name-only line | 9 | |
| BP number, amount matches none of that member's payments (R20, R90, R100 ×4, R150 ×3, R160, R225, R250, R300 and others; money not in the app, or several members in one line) | 17 | |
| BP number, the payment was undone but its money is in the bank (the P-xxxx restore) | 1 | |
| Name only (5 name one member whose payment is tied to another line; the rest name several members or none) | 11 | |
| Society name as the reference | 4 | R380 |
| Not member money (R18.65 and R0.65) | 2 | |

All 27 BP lines together come to R2,930.

**Payments side: 64 confirmed payments with no bank line (R5,095); none are waiting for a check.**

| Reason | Payments | Amount |
|---|---|---|
| Cash to an admin (no line by nature: banked as unnamed cash deposits) | 30 | R2,045 |
| Cash or bank deposit slips | 10 | |
| EFT with no slip (early Nov) | 3 | |
| EFT whose line was moved to another payment in the 21–22 Dec repairs (P-xxxx, P-xxxx: probably copies) | 2 | |
| EFT whose paid date is wrong (P-xxxx: the slip says R150 on 28 Nov, the paid date says 13 Dec; its line is untied) | 1 | |
| R75 EFTs of 28 Nov–2 Dec with slips but no line naming them (the nearby free R75 lines carry other names or the society's name) | 18 | |

**Bottom line.** What is left untied today is not a matching problem. It is cash with no reference, money the app doesn't have as a
payment, and about 10 old one-tap ties that look wrong. No safe rule links more of today's 76 lines. The gain is on future
statements, and in safety: today's 75% "automatic" goes through a loose one-admin tap.

## Rules simulated on all 933 lines

Each rule was run from scratch, as if nothing were tied, and its pairs were compared with today's ties. "Differ" means the rule
picked another payment.

| Rule | Lines | Agree | Differ | Doubt |
|---|---|---|---|---|
| **T0, today's certain rule, BP part** (BP in ref, exact amount or +R5 cash, ≤3 days, the only pair both ways) | 414 (44%) | 406 | 8. In 6 of them the rule takes the same-day BP line and the old tie took an older name-only line: the rule is likely right | ~2 (0.5%) |
| **T1, new: same member, same amount** (BP in ref; the member has as many same-amount lines as payments within 3 days; pair them in date order) | +64 (6.9%) | 63 of 63 tied go to the same member and amount (50 exact; 13 swap two identical payments of one member, so the money is the same) | 0 to another member | 0 |
| BP, 4–7 days, only pair | +2 | 2 | 0 | 0 |
| Slip amount and date (±1 day), only pair | 18 (overlaps) | 18 | 0 | 0 |
| Slip reference words in the line, exact amount, ≤3 days, only pair | 64 (overlaps) | 62 | 2 to another member | 3% |
| Name (surname and first initial point to one member), exact amount, ≤3 days, only pair | 142 (15%) | 138 | 1 to another member (already flagged by the 22 Dec repair) and 3 where the old tie used another line | 1–3% |
| Payer register (approximated in SQL; this is **in today's certain tier**) | 142 | 135 | 4 to another member | ~3%, verify with the real code |
| Amount and day only (±1 day, only pair, no BP or name) | 9 | 8 | 1 to another member | 11%: never automatic |

T0 + T1 tie about **51% of lines automatically with ~0.5% doubt**. Name, slip reference and slip amount with one admin bring
"one tap" to about **67%**. The rest (~33%) needs a person: cash with no reference, the society's name as the reference, amounts
that differ, several members in one line, and names that are ambiguous or not members. That stays so until the references improve.

The old one-tap "Save this check" (`web/admin/moneycheck.js` → `adminSettleLines`, still on main) uses a BP number or a name, within
R5 and 10 days, closest first, with no uniqueness check. It made 702 ties. The 21–22 Dec repairs moved 6 of them and suggested 3
more, and the strict rules above disagree with about 10.

## Options, ranked

| # | Option | Extra auto-linked | False-link risk | Effort |
|---|---|---|---|---|
| 1 | **Add T1 (same member, same amount, date order) to the certain tier.** Run the old "Save this check" through the same tiers so it never ties on the loose rule again | +7% automatic (T0+T1 ≈ 51%) | ~0: a swap stays inside one member and one amount | S |
| 2 | **Nudge the members who leave out the BP number.** 66 members never type it (20% of all lines), 83 sometimes (14%). After an admin confirms a payment whose line had no BP number, Home shows "Next time type BP-0042 as the reference" with Copy. Admins get the list for a WhatsApp reminder | If half switch: +15% certain | None | S |
| 3 | **One-admin tier for strong but not certain matches:** name to one member, slip reference in the line, slip amount and date, BP at 4–7 days, payer memory with 2 or more approved ties (today these need two admins). A second admin spot-checks 5 random ones a week | +15–17% in one tap (≈67% in all) | 1–3% each; caught by the spot check and Put back | M |
| 4 | **Cash batches:** an admin who banks members' cash records the batch in the app (which cash payments, the total, the day) and types one batch code as the deposit reference. Tie the batch to its line(s) by total | Most of the 7% cash lines (33 of the 76 left today) | Low if the total is exact | M |
| 5 | **Bank-first drafts:** a line with one member's BP number (or a unique name) and no app payment becomes a to-check payment tied to that line; a different admin confirms it, as Record does today. Use the slip's confident date when the typed paid date is more than 3 days away (P-xxxx) | No more automatic ties; removes typing for ~3% of lines (27 of the 76 left today) | As Record today (two people) | M |
| 6 | **Feeds and pay-by-bank.** The Capitec CSV import is built; check its columns with one real file and make it the default (S). Capitec Pay or pay-by-bank through Stitch or Ozow gives each payment its BP reference and a confirmation the app receives. Cost found only on third-party pages, unverified: about 1.5–2% a payment, roughly R850–R1,100 a month on ~R56k a month collected. Money may arrive as batched settlements. Capitec Business feeds go to Sage (via Yodlee) and Stub, not to our own app | Up to ~100% for members who use it | Low | L, and a cost: the owner decides |

Not worth it now: a check digit on BP numbers. BP references are 99.1% right, and a new reference format means re-teaching every
member.

## Who approves what (proposal)

| Tier | Rule | Who |
|---|---|---|
| Automatic (by the app on save and every night) | T0: BP, exact amount (or +R5 cash), ≤3 days, only pair. T1: same member, same amount, n = n, ≤3 days | No admin |
| One admin | Name to one member; slip reference in line; slip amount and date; BP at 4–7 days; payer memory with 2 or more approved ties; **payer register alone (move it down from certain until measured with the real code)** | One full admin; a second admin spot-checks a random 5 a week |
| Two admins (as today) | Amounts that differ, splits, groups, the society's name, cash with no batch, amount and day only, Claude's suggestions, moving a tied line | One admin asks, a different full admin approves |

Undo and audit for automatic ties:

- Each tie keeps `how: 'app'`, the rule (`t0` or `t1`), the rule version and its evidence: numbers only (days, amounts, "BP in
  reference").
- Put back (any full admin) sets `noAuto` and unlearns the payer memory, as today.
- A super admin setting turns automatic tying off.
- Night log: "The app tied N lines (R…)".
- Bank vs app shows "N tied by the app" next to the agree/apart total, so a pass that rests on automatic ties can be seen.
- A tie never confirms a payment and never moves money.

## Notes

- I created no scratch files. One empty session-scoped temp table (`x_dummy`, gone when the SQL session closed) was made by mistake
  in an early query. No data was written.
- The payer-register figures are a SQL approximation of `payers.matchPayers`. Re-run them with `tiematch.js` on exported data before
  changing that tier.
- Sources for option 6: Capitec accounting integration page and press on the Capitec–Stub deal (Oct 2025); Stitch Capitec Pay and VRP
  pages (Dec 2025); fee figures are from third-party comparison pages and not confirmed. The Capitec website could not be opened from
  this session (network blocked).
