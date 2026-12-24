# Build 2 "The admins' day" (branch `ccr-55b08aec-bvr0fh-admins-day`). The owner said yes on 24 Dec 2026.
Read 0-rules.md and docs/reviews/2026-12-ideas.md (money) (ideas 1, 2, 3 and sections B and C), in docs/handoff/next.
1. Confirm answers at once: what adminDecidePayment does only to learn (payerLearn, memoryLearnPayment and the like) runs after the answer (EdgeRuntime.waitUntil in index.ts, with a fallback for tests).
   Nothing that moves money, holds or the ledger may move after the answer. A failure there is kept as a fault (errlog) and the nightly run catches up what was missed: prove both.
   adminPayoutHeld no longer reads the whole member list only to count: use counts that exist, and prove the numbers are the same. To do asks in two waves: what the admin sees first, then the rest;
   the same reads are not made twice in one opening. Say how many server and database calls one To do opening makes before and after, measured with the test store.
2. "Waiting for a different person": after an admin records payments (one or many), one button opens WhatsApp with a text such as "6 payments (R450) wait for a different admin" and a link to To do.
   Counts and total only, no names or BP numbers. Also on To do where an admin's own recorded payments wait. A different person still confirms.
3. One slip, one download: opening a payment asks for the link once and downloads the slip once; show it and read it from the same bytes, in memory only, dropped when the payment is done or the
   page closes. The log line "Opened document" stays for the first opening by each admin per page visit. The link's end time must still be respected.
No new polling. No change to who may confirm.
