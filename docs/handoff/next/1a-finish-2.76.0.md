# Finish 2.76.0 first (pull request 316, branch `ccr-55b08aec-bvr0fh`)
The money review (24 Dec 2026) found no money lost or doubled. Still to do, each with its test first:
- **Done** (test first, 24 Dec 2026): an older payment that finished another contribution after a part payment (it would have refused a stop of L-0003); Help to finish goes back after the 90-day write-off too.
1. **To do: the hold counts as if it never happened** (the owner's "yes", 24 Dec 2026; `callstoprules.js` about lines 156 and 178, a few lines and tests). A member paid the stopped contribution on time, was late for the next one and went on hold. If that money, had there been no mistake, would have paid the next one on time, the hold is void, whether an admin had confirmed the payment or not. The day the payment reached the app decides.
2. **To do: the card's figures** (`callstop.js` about lines 151-156). After a server stop half way and two checks at once the card can show R0; the money itself is right. Work the totals out from the members' `callStops` and the gifts in `giftBack`, saved in a transaction.

The full unit run has not been repeated since these fixes. Then a short Opus review of the fixes, `npm test --prefix tests`, all checks green, mark ready, rebase merge, watch "Test and deploy", ping for 2.76.0.
After it is live the owner sets More > Admins > Death certificates to 6 months: until then nothing is deleted, though the privacy notice says so.

**Check first:** CI's integration job failed on `81cd859` (`tests/int/daily.test.mjs`: the night deleted no certificates). Likely cause, fixed in `files.js`: Storage answers 400, not 404, for a file that is already gone, and that stopped the job. Not proven until the integration job is green on the branch's head.
