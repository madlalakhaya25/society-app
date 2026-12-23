# Take over this build: stopping a wrongly approved death request (2.58.0)

Written 23 Dec 2026 by the `ccr-...` profile, in case it runs out before the work is finished. The nine how-to videos (2.57.2) are done.
Read `CLAUDE.md` and `HANDOFF.md` first. Delete this file when 2.58.0 is live.

## The build: two full admins stop a wrongly approved death request: release 2.58.0
**State:** being built by the `ccr-...` profile on 23 Dec 2026. Its pull request and branch, when there is one, hold the newest code; if there is
none, start from this brief. It moves members' money: get it reviewed on its own before merging.
The question the owner said yes to: "do you want two full admins to be able to stop a wrongly approved death request before the first money is
paid to the family? The contribution would close, what members paid would become their money paid ahead, and nobody would be on hold for it."

The brief:
Today: once an approved request's contribution (L-…) has opened, nobody can stop it (deathform.js statusList, admincalls.js
adminUpdateRequest). While it still waits in line, one admin can already set it back: leave that as it is.

Rules to build
1. A new two-admin fix kind (fixes.js registerFix/askFix/fixOnce, TWO_ADMIN_FIXES on server and page): one full admin asks with a reason,
   a DIFFERENT full admin approves in To do. Never for their own family (notOwnBp). Everything is checked again on approval.
2. Only while no money went to the family: refuse when any part is paid, and also while a payment to the family is filled in or approved
   but not paid (say: cancel that one first). Refuse when the next of kin has taken over because of this death (say: put that back first).
3. The contribution closes as "stopped" and counts nowhere as owed: not owed, not kept owing (arrears), not for someone brought back
   (missedWhileAway, owedWhenLeft) or whose wrong "Mark as left" is undone (leftundo.js), not in reminders, holds, the on-time streak,
   collections for a family, Help to finish, the boost pot, or progress posts.
4. What each member paid for it (from a payment, a part payment, or their money paid ahead) becomes money paid ahead, to the cent, with its own
   credit line, once only, also if the server stops half way (many members: do it so it can be run again and never doubles, look at how
   closing and boost give-back do this). Help given for this family goes back to the givers in the same way; pot money goes back to the pot.
5. Nobody is on hold for it: a hold only for this contribution ends and is kept void (like 'left-mistake' in rules.js), and a hold for
   several contributions stays for the others. A death during such a void hold is not stopped by it. Extra time for it goes.
6. A payment for it that still waits for a check: when it is confirmed later, the money becomes paid ahead. Undoing or restoring an
   older payment for it, bank line repairs, the nightly checks (nightcheck.js), Bank vs app (bankgap.js) and the ledger must still add up:
   money in stays money in, it only moves from "contribution" to "paid ahead". Find every reader of calls and prove it with tests.
7. The request goes to "disputed" (more checks needed), so the admins can then reject it with a reason, or approve it again, which opens a new
   contribution. The person on the family list is treated as the app treats a request set back today. Its certificate and ID number may
   be used again by the same request.
8. The next request in line opens as usual.
9. Words. Admin: plain, on the request card and in Needs your approval, with how many members paid and how much would move. A ready kind
   WhatsApp text for the group for an admin to send: no name of the family, no reason. Members: a member who paid sees once, calmly, that the
   contribution was stopped and what they paid is now money paid ahead (zu, xh, st, tn drafts in web/member/lang/, needed by the unit
   tests); a member never sees why or which admins. The family's own page must read right and kind. Never the word fraud.

**How:** read `lib/fixes.js`, `kin.js` and `leftundo.js` (the newest two-admin examples), then `admincalls.js`, `admindoubles.js` (closing),
`callline.js`, `boost.js`, `early.js`, `pot.js`, `rules.js`, `ledger.js`, `nightcheck.js`, `bankgap.js`. List every reader of contributions before
writing, and prove each with a test. Pure rules in their own small file; an integration test in `tests/int/`; translations for new
member lines; new page files in the service worker SHELL list. When a rule cannot be kept, refuse and say what to do.
The money plan R2 then takes the next free version after this one.

## After this
1. Privacy notice: say that Claude reads slips and certificates, and delete death certificates 12 months after the request is finished
   (the owner said yes on 23 Dec 2026).
2. The Help to finish rollout is the owner's to do in the app (`HANDOFF.md`, section 2). Never switch it on from code.
3. Not checked: whether a buddy was already linked as a member's payer before the fix above.
