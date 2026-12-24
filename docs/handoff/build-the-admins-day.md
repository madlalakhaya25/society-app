# Build in progress: "The admins' day" (branch `speed`)

For whoever takes over. The lead removes this file before release. No version bump, CHANGELOG or HANDOFF edits on this branch: the
lead adds them. Code comments say 2.77.0 (a guess: 2.76.0 is another branch). Correct it if the release gets another number.

## Done
- **Confirm answers at once** (`adminDecidePayment`). Learning who paid (payer register, payer memory) runs after the answer:
  `core.js afterAnswer`, `index.ts` (EdgeRuntime.waitUntil), `afterpay.js`. A note in `learnQueue/{P-…}` is saved with the decision and
  deleted when learned. A failure is a fault `after:learn`; `nightLearn` (daily.js) catches up. Tests: `unit/afterpay`, `int/afterpay`
  (the int test has not been run: no local Supabase here, CI runs it).
- **`adminPayoutHeld`** counts from the roster (`payout.js collectedSeen`), not from every member. `unit/payoutheld` proves the numbers
  are those of `collectedFor`; a check was added to `int/heldback` (CI).

- **To do in two waves** (`todowaves.js` rules, `shell.js` loadFirst/loadRest/loadTodo, `todo.js` rowsView, roster op `calls` `open: true`).
  Tests: `unit/todowaves` (11 guards broken on purpose, all caught). Measured, 200 invented members, real page and real server code,
  before -> after: sign-in and first To do 17 -> 15 server calls, 60 -> 56 database calls; To do again 11 -> 9, 26 -> 18; Payments to
  check 17 -> 12, 52 -> 34. With slow answers simulated, the first card shows after 0.3 s, not 5.6 s; all of it about as late as before.

## Not done (nothing is half written)
1. **Next step:** "Waiting for a different person". A pure rule (own `to-check` payments: `recordedBy` is me) giving "6 payments (R450)
   wait for a different admin" and a link to To do; a `shareWa` button after recording (`members.js` recordForm and quickView,
   `moneycheck.js` Record all, `bankgap.js`, `bankacts.js`) and on To do. Counts and total only.
2. One slip, one download: new `web/admin/slipkeep.js` (add to `sw.js` SHELL), used by `todoitems.js` readProofFor, loadThumbs, openFile.
   One link and one download per payment, in memory, dropped when decided or closed; ask again when the 600 s link has ended.
3. Full unit run (not repeated since these changes), a look at the pages at 360 px, draft CHANGELOG, CI's int and screens checks.

## Must never move after the answer of a confirm
The payment's status and `applied`, the member (calls, credit, part, holds), the ledger entry, early help, Help to finish, their
activity-log lines, and the `learnQueue` note. All are in the one transaction. Only learning may run later, and it may run twice.

## Decisions
- The note is its own document, so the payment is never written after the answer. Browsers cannot read it.
- Learning reads the payment again first: confirmed teaches; rejected or undone takes back. It checks once more at the end.
- `collectedFor` stays as it is for filling in, approving and paying a payout. The roster count is only for what is shown.
- Slips: the server still logs "Opened document" for every link it gives; the page asks for one link per visit. The page never
  tells the server to skip the log line.
- No new polling, no change to who may confirm, no names or BP numbers in the WhatsApp text.

## How to test
`npm test --prefix tests` (about 4 minutes; 1,246 passed before this build). One file: `node --test tests/unit/afterpay.test.mjs`.
Do not run the screens or Back checks locally. Break each guard once on purpose to see its test fail.
