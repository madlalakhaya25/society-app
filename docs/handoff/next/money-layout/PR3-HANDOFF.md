# Handoff: PR 3, one Approvals page (not finished)

## Where everything is (26 Dec 2026, about 08:45 UTC)
| | Branch | State |
|---|---|---|
| PR 1, 2.89.0: super admin confirms alone, counts, doors | #352 | **Merged and live 26 Dec 2026.** |
| 2.89.1: the review's small fixes to PR 1 | #353 | **Done.** |
| PR 2, 2.90.0: Money tab, Bank and fixes | #354 | **Done** (the owner said yes to the look). |
| PR 3: one Approvals page | `ccr-55b08aec-bvr0fh-pr3-approvals` | In progress, not finished, no pull request |

## Rules
- Read `README.md` (the plan; it wins), `BUILD-RULES.md`, `workflow.md`, `design.md` and the three pictures in this folder first. Paths that start with S/ in BUILD-RULES are this folder's files.
- PR 1, 2.89.1 and PR 2 are done. Rebase PR 3 on main once #354 is in. Then add the version, changelog and HANDOFF, squash the "Saved work in progress" commit into proper ones.
- The owner decided: paying a family always needs two people; the super admin switch is turned on by him only; no bead details on money lists, but the bead cloth on an open contribution stays, shown on a tap.
- **Show the owner pictures of the real screens (made-up data) and wait for his yes before merging PR 3.** A separate reviewer, not the builder, checks each one.
- Tests: `npm test --prefix tests`. Never the screens or Back checks locally. No AI attribution; commit as Khaya Madlala. No real member data. Never write to the live database.

## What PR 3 must do
1. One Approvals page: For me, With others, Done (`C-approvals.jpg`), bringing together the inbox, Needs your approval, Confirm with one tap and With another admin, each record once. Payments to check and Possible doubles stay on To do. Old names and links keep working.
2. For me: families, changes money, records only, one admin is enough; one-admin and two-admin items never mixed.
3. A family payment is a link only: never a tick box, Tick all, bulk bar or approve button. With a test.
4. Rows say what is wrong first. Money rows are opened first, then may be ticked (10 together, as today). The bar at the bottom only when something is ticked; Accept and Confirm stay separate steps. Every warning stays.
5. Done: this visit, plus links to the log and Claude's history. No server change.
6. The same row look on the ledger, Reference reminders and Record a payment.

## Done and left (paused 26 Dec 2026 to save tokens)
All seven items are built and committed on this branch; 1,730 of 1,730 unit tests pass on 2.88.10. `tests/screens/shoot.cjs`, `nav.cjs` and `fixture.cjs` were edited and not run.

Left:
1. Rebase on main (PR 1, 2.89.1 and PR 2 are in it). Reuse PR 2's row look (`.bxd`, `.bxt`, `.bxsec` in the "money pages" block of `style.css`), and rename "Bank vs app" and "Fix the money" in `approvals.js`. In `todo.js` `approvalParts` use PR 1's `asksOther` for `mine`; put its `o.alone` wording in "How this works"; merge the `sw.js` SHELL line. Always keep PR 1's rules for who may confirm.
2. Look at 320 and 360 px, take the pictures (made-up data), show the owner and wait for his yes.
3. Version, CHANGELOG, HANDOFF; a separate review; CI.

Check in the review: "Accept all" still accepts money rows that were not opened, as before; "Tick all" now takes only opened ones.
