# Finish 2.76.0 first (pull request 316, branch `ccr-55b08aec-bvr0fh`): done, 24 Dec 2026, waiting for the review
The money review (24 Dec 2026) found no money lost or doubled. What was left, each done with its test first:
- **Done** (test first, 24 Dec 2026): an older payment that finished another contribution after a part payment (it would have refused a stop of L-0003); Help to finish goes back after the 90-day write-off too.
1. **Done (test first): the hold counts as if it never happened** (the owner's "yes", 24 Dec 2026; `callstoprules.js` about lines 156 and 178, a few lines and tests). A member paid the stopped contribution on time, was late for the next one and went on hold. If that money, had there been no mistake, would have paid the next one on time, the hold is void, whether an admin had confirmed the payment or not. The day the payment reached the app decides.
2. **Done (test first): the card's figures** (`callstop.js` about lines 151-156). After a server stop half way and two checks at once the card can show R0; the money itself is right. Work the totals out from the members' `callStops` and the gifts in `giftBack`, saved in a transaction.

Full unit run after both fixes: 1,313 pass. Left: a short Opus review of fixes 1 and 2 (commits after a4dcb85), all checks green, mark ready, rebase merge when the owner says, watch "Test and deploy", ping for 2.76.0.
After it is live the owner sets More > Admins > Death certificates to 6 months: until then nothing is deleted, though the privacy notice says so.

**Checked:** CI's integration job failed on `81cd859` (`tests/int/daily.test.mjs`: the night deleted no certificates). The `files.js` fix (Storage answers 400, not 404, for a file that is already gone) made it green on `a4dcb85`.
