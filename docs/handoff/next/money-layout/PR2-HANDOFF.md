# Handoff: PR 2, the Money tab and Bank and fixes (not finished)

## Where everything is (26 Dec 2026, about 08:45 UTC)
| | Branch | State |
|---|---|---|
| PR 1, 2.89.0: super admin confirms alone, counts, doors | #352 | **Merged and live 26 Dec 2026.** |
| 2.89.1: the review's small fixes to PR 1 | `ccr-55b08aec-bvr0fh` (last commit "Saved work in progress" if not finished) | In progress; merge it first, once the checks are green. (1) An owner must not be able to clear their own BP number, say "not a member" and confirm their own payment: keep earlier numbers on the admin record (admin.js adminSetAdmin, adminsuper.js adminSetSuperAlone, notOwnBp). (2) A copy decided "Both are real" leaves Approvals. (3) `expect` holds copyOf and the accept time (admindoubles.js). (4) The refunds door reads no whole member records (todo.js loadRefunds). (5) Settings words in super.js. |
| PR 2: Money tab, Bank and fixes | `ccr-55b08aec-bvr0fh-pr2-money` | In progress, not finished, no pull request |
| PR 3: one Approvals page | `ccr-55b08aec-bvr0fh-pr3-approvals` | In progress, not finished, no pull request |

## Rules
- Read `README.md` (the plan; it wins), `BUILD-RULES.md`, `workflow.md`, `design.md` and the three pictures in this folder first. Paths that start with S/ in BUILD-RULES are this folder's files.
- Merge in the order 2.89.1, PR 2, PR 3. Rebase PR 2 on main once 2.89.1 is in, and PR 3 once PR 2 is in. Then add the version, changelog and HANDOFF, squash the "Saved work in progress" commit into proper ones.
- The owner decided: paying a family always needs two people; the super admin switch is turned on by him only; no bead details on money lists, but the bead cloth on an open contribution stays, shown on a tap.
- **Show the owner pictures of the real screens (made-up data) and wait for his yes before merging PR 2 or PR 3.** A separate reviewer, not the builder, checks each one.
- Tests: `npm test --prefix tests`. Never the screens or Back checks locally. No AI attribution; commit as Khaya Madlala. No real member data. Never write to the live database.

## What PR 2 must do
1. Money tab in four parts: Money in, Families, Bank and fixes, Books (`A-money.jpg`). The full contribution card with its bead cloth and all its buttons opens on a tap.
2. Fix the money moves in from More; its old name and links keep working.
3. One "Bank and fixes" page (`B-fixes.jpg`): one upload (or one clear door to the right upload), then "This statement" (all 18 groups of `lib/bankgap.js`, its total right to the cent) and "Checks on all records", loaded only when opened. Never one total for both.
4. A test that every group, tool and check has exactly one place (`tests/unit/bankplaces.test.mjs`).

## Done and left (26 Dec 2026)
Built and committed on this branch; 1,728 of 1,728 unit tests pass on 2.88.10. No server files changed. The pictures were shown to the owner; **wait for his yes**.

Left:
1. Rebase on main (after 2.89.1); keep PR 1's rules. Code comments call it 2.90.0.
2. Fix: the tick box touches the blue border of an opened row; the Money page badge (2) and the count on Bank and fixes (15) do not count the same things; "Say who paid" and the ticked lists can be folded to make the page shorter (it is still about 4.6 phone screens).
3. The one upload saves a chosen statement at once ("Save this check" stays separate): the owner must agree, it was two uploads before.
4. A separate review, version, CHANGELOG, HANDOFF, CI, merge.
5. Later: re-record the videos a-bank, a-bankgap, a-fix, a-line; old page names in some server texts and approvals.js.
