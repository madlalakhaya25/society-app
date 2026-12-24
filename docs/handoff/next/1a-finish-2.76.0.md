# Finish 2.76.0 first (pull request 316, branch `ccr-55b08aec-bvr0fh`)
The money review (24 Dec 2026) found no money lost or doubled. Still to do, each with its test first:
1. **Older part payment** (`callstoprules.js`): done when the commit "an older payment that finished another one after a part payment" is on the branch. Without it a stop of L-0003 is refused.
2. **Help to finish after the 90-day write-off** (`callstop.js`, `!b.done`): it must go back too, never twice, and admins must be told what really moves.
3. **The hold counts as if it never happened** (the owner's "yes", 24 Dec 2026; `callstoprules.js`, about line 169): a member paid the stopped contribution on time, was late for the next one and went on hold. If that money, had there been no mistake, would have paid the next one on time, the hold is void, whether an admin had confirmed the payment or not. The date the payment reached the app decides.
4. **The card's figures** (`callstop.js`, about line 153): after a server stop half way and two checks at once the card can show R0. The money itself is right.

Check the commit list on the branch for which are done. Then: a short Opus review of 2 and 3, `npm test --prefix tests`, all checks green, mark ready, rebase merge, watch "Test and deploy", ping for 2.76.0.
After it is live the owner sets More > Admins > Death certificates to 6 months: until then nothing is deleted, though the privacy notice says so.
