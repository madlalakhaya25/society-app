# The money pages, easier to work with (plan of 26 Dec 2026; PR 1 and PR 2 are live, PR 3 is built)
The owner: "not really structured or layered out properly, although its functionality is necessary... also the fix the money section... so plan it out". Pictures: `A-money.jpg`, `B-fixes.jpg`, `C-approvals.jpg`. Every tool's new place and the duplicates: `workflow.md`. The one look: `design.md`.

**Where the two reviews and the pictures differ, this holds:**
- No rule changes. Rows that move money are opened first and may then be ticked, at most 10 together, as today (not "one at a time" as `design.md` rule 8 says).
- A family payment is a door in Approvals, never a tick box or a bulk confirm. It is approved on its full card only.
- Bank has two parts: "This statement" (its total to the cent) and "Checks on all records". They are never one total.
- One-admin and two-admin items stay in separate sections.
- The bead cloth on an open contribution stays (the owner asked for it on 24 Dec); the plan shows it on a tap. He said yes to it on 26 Dec.
- "Done" starts as links to the activity log and Claude's history.

**Order: three pull requests** (26 Dec 2026, the owner wants pull requests combined where possible; Opus high for the money rules and all reviews):
1. **PR 1 (2.89.0, built):** one confirmer (the switch), two admins on money recorded twice, counts right on To do, and doors to approvals that were hidden. Doors for other money waiting and for "Claude saw these in the bank" are left out: both need a server change (a cheap count), so they come with PR 3.
2. **PR 2 (2.90.0, #354, built):** the Money tab in four parts; Fix the money moves in from More; Bank and fixes (This statement, then Checks on all records); one statement upload; the new rows on all of these.
3. **PR 3 (2.91.0, built, open PR):** one Approvals page (For me, With others, Done), and the new rows there and on the remaining money pages (ledger, reminders, record a payment). Family payments are doors only in Approvals.

**Decided 26 Dec 2026:** the bead cloth shows when the contribution is opened with a tap (he said yes to the pictures of PR 2).

**Decided 26 Dec 2026:** a super admin may be the only confirmer "for all money and app related", or two normal full admins, "for now... once done and everything is clean, two admins". Built in PR 1 (a switch the owner turns on, and off again when all is clean). Approving and paying a family stays with two people (confirmed by the owner the same day); other money in or out and paying back credit are covered by the switch.
